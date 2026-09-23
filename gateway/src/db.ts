/**
 * D1 L2 cache helpers (prepared statements).
 *
 * `cached_quotes` has `symbol` as PRIMARY KEY (one row per symbol), so fresh
 * vs stale is purely an `updated_at` comparison — no dedup needed. All public
 * functions tolerate D1 errors (logged, returned empty) so a DB blip degrades
 * to an L3 Finnhub fetch rather than failing the request.
 */
import type { CachedQuote, NewsItem, SectorAggregate } from './env';

/** D1 row shape for `cached_quotes`. */
interface QuoteRow {
	symbol: string;
	price: number;
	change: number;
	change_percent: number;
	high: number;
	low: number;
	open: number;
	previous_close: number;
	updated_at: string;
}

function rowToQuote(r: QuoteRow): CachedQuote {
	return {
		symbol: r.symbol,
		price: r.price,
		change: r.change,
		change_percent: r.change_percent,
		high: r.high,
		low: r.low,
		open: r.open,
		previous_close: r.previous_close,
		updated_at: r.updated_at
	};
}

function placeholders(n: number): string {
	return Array.from({ length: n }, () => '?').join(',');
}

/** Read rows fresher than `cutoffIso` (ISO-8601 UTC) for the given symbols. */
export async function readFreshQuotes(
	db: D1Database,
	symbols: string[],
	cutoffIso: string
): Promise<CachedQuote[]> {
	if (symbols.length === 0) return [];
	const sql = `SELECT symbol, price, change, change_percent, high, low, open, previous_close, updated_at
		FROM cached_quotes
		WHERE symbol IN (${placeholders(symbols.length)}) AND updated_at > ?`;
	const res = await db
		.prepare(sql)
		.bind(...symbols, cutoffIso)
		.all<QuoteRow>();
	if (!res.success) return [];
	return (res.results ?? []).map(rowToQuote);
}

/**
 * Read all cached rows for the given symbols in a SINGLE query (no freshness
 * filter). The serving path partitions the result into fresh vs stale in JS
 * by comparing `updated_at` — halving D1 round-trips vs the old two-stage
 * (readFreshQuotes + readStaleQuotes) cascade.
 *
 * Chunked at 90 symbols: D1 hard-caps bound parameters at 100, and the warm
 * caller can build lists of ~128 (80 stock + ~48 crypto). Past the limit the
 * query throws, callers' `.catch(() => [])` swallow it, and warm silently
 * refetches the entire universe every cycle — exactly the failure chunking
 * prevents. Slices are independent (JS-side TTL partition happens later), so
 * sequential awaits are purely mechanical.
 */
const READ_CHUNK = 90;

export async function readQuotes(db: D1Database, symbols: string[]): Promise<CachedQuote[]> {
	if (symbols.length === 0) return [];
	if (symbols.length <= READ_CHUNK) return readQuotesChunk(db, symbols);
	const out: CachedQuote[] = [];
	for (let i = 0; i < symbols.length; i += READ_CHUNK) {
		out.push(...(await readQuotesChunk(db, symbols.slice(i, i + READ_CHUNK))));
	}
	return out;
}

async function readQuotesChunk(db: D1Database, symbols: string[]): Promise<CachedQuote[]> {
	const sql = `SELECT symbol, price, change, change_percent, high, low, open, previous_close, updated_at
		FROM cached_quotes
		WHERE symbol IN (${placeholders(symbols.length)})`;
	const res = await db
		.prepare(sql)
		.bind(...symbols)
		.all<QuoteRow>();
	if (!res.success) return [];
	return (res.results ?? []).map(rowToQuote);
}

/** Upsert quotes in a single batched statement (respects D1 write budget). */
export async function upsertQuotes(db: D1Database, quotes: CachedQuote[]): Promise<void> {
	if (quotes.length === 0) return;
	const stmt = db.prepare(
		`INSERT INTO cached_quotes (symbol, price, change, change_percent, high, low, open, previous_close, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(symbol) DO UPDATE SET
			price = excluded.price,
			change = excluded.change,
			change_percent = excluded.change_percent,
			high = excluded.high,
			low = excluded.low,
			open = excluded.open,
			previous_close = excluded.previous_close,
			updated_at = excluded.updated_at`
	);
	const batch = quotes.map((q) =>
		stmt.bind(
			q.symbol,
			q.price,
			q.change,
			q.change_percent,
			q.high,
			q.low,
			q.open,
			q.previous_close,
			q.updated_at
		)
	);
	await db.batch(batch);
}

/** Read all cached quotes fresher than `cutoffIso` (for price-history recording). */
export async function readAllCachedQuotes(
	db: D1Database,
	cutoffIso: string
): Promise<CachedQuote[]> {
	const res = await db
		.prepare(
			'SELECT symbol, price, change, change_percent, high, low, open, previous_close, updated_at FROM cached_quotes WHERE updated_at > ?'
		)
		.bind(cutoffIso)
		.all<QuoteRow>();
	if (!res.success) return [];
	return (res.results ?? []).map(rowToQuote);
}

/** Read cached market news for a category, fresher than `cutoffIso`. */
export async function readCachedNews(
	db: D1Database,
	category: string,
	cutoffIso: string
): Promise<NewsItem[] | null> {
	const res = await db
		.prepare('SELECT items, updated_at FROM cached_news WHERE category = ? AND updated_at > ?')
		.bind(category, cutoffIso)
		.first<{ items: string; updated_at: string }>();
	if (!res) return null;
	try {
		return JSON.parse(res.items) as NewsItem[];
	} catch {
		return null;
	}
}

/** Write-through market news for a category (single row, JSON items). */
export async function upsertCachedNews(
	db: D1Database,
	category: string,
	items: NewsItem[]
): Promise<void> {
	await db
		.prepare(
			`INSERT INTO cached_news (category, items, updated_at) VALUES (?, ?, ?)
			ON CONFLICT(category) DO UPDATE SET items = excluded.items, updated_at = excluded.updated_at`
		)
		.bind(category, JSON.stringify(items), new Date().toISOString())
		.run();
}

/** Append a warm-cycle run row (telemetry). */
export async function recordWarmRun(
	db: D1Database,
	run: { started_at: string; ms: number; fresh: number; failed: number; skipped: boolean; reason: string | null }
): Promise<void> {
	await db
		.prepare(
			`INSERT INTO warm_runs (started_at, ms, fresh, failed, skipped, reason)
			VALUES (?, ?, ?, ?, ?, ?)`
		)
		.bind(run.started_at, run.ms, run.fresh, run.failed, run.skipped ? 1 : 0, run.reason)
		.run();
}

/** Read cached sector aggregates fresher than `cutoffIso` (single JSON blob). */
export async function readCachedSectors(
	db: D1Database,
	cutoffIso: string
): Promise<SectorAggregate[] | null> {
	const res = await db
		.prepare('SELECT data, updated_at FROM cached_sectors WHERE id = 1 AND updated_at > ?')
		.bind(cutoffIso)
		.first<{ data: string; updated_at: string }>();
	if (!res) return null;
	try {
		return JSON.parse(res.data) as SectorAggregate[];
	} catch {
		return null;
	}
}

/** Write-through sector aggregates (single-row upsert). */
export async function upsertCachedSectors(
	db: D1Database,
	sectors: SectorAggregate[]
): Promise<void> {
	await db
		.prepare(
			`INSERT INTO cached_sectors (id, data, updated_at) VALUES (1, ?, ?)
			ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
		)
		.bind(JSON.stringify(sectors), new Date().toISOString())
		.run();
}

/** Legit Finnhub news categories (anything else in cached_news is junk). */
export const NEWS_CATEGORIES = ['general', 'forex', 'crypto', 'merger'] as const;

/**
 * Daily D1 housekeeping (best-effort, never throws): prune append-only
 * telemetry/dedup tables and drop cached_news rows written with
 * user-injected categories. Idempotent — safe to run multiple times a day.
 */
export async function pruneD1(db: D1Database): Promise<void> {
	const newsAllow = NEWS_CATEGORIES.map(() => '?').join(',');
	const stmts = [
		// warm_runs: ~1,440 rows/day of telemetry — keep 7 days.
		db.prepare(`DELETE FROM warm_runs WHERE started_at < ?`).bind(cutoffIso(7)),
		// ai_insights: hour/day-keyed cache rows — keep 7 days.
		db.prepare(`DELETE FROM ai_insights WHERE created_at < ?`).bind(cutoffIso(7)),
		// economic_alerts_sent: dedup pairs — keep 30 days.
		db.prepare(`DELETE FROM economic_alerts_sent WHERE sent_at < ?`).bind(cutoffIso(30)),
		// cached_news: remove rows outside the category allowlist.
		db.prepare(`DELETE FROM cached_news WHERE category NOT IN (${newsAllow})`).bind(...NEWS_CATEGORIES)
	];
	await db.batch(stmts);
}

/** ISO cutoff string `days` ago (D1 stores ISO text timestamps). */
function cutoffIso(days: number): string {
	return new Date(Date.now() - days * 86_400_000).toISOString();
}
