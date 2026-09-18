/**
 * `GET /history/:symbol?range=1y&interval=1d` — read-through OHLCV cache.
 *
 * Cascade mirrors quotes:
 *   - **L1** Workers Cache API (per symbol+range+interval, regional)
 *   - **L2** D1 `cached_history` (fresh-by-TTL)
 *   - **L3** Yahoo Finance (crumb/cookie auth'd)
 *
 * TTL is market-aware: 5 min during cash session, 1 hour when closed.
 * Stale D1 data is served as fallback if Yahoo fails.
 */
import type { Env } from '../env';
import { isMarketOpen } from '../market-hours';
import { cacheGet, cachePut } from '../cache';
import { fetchYahooHistory } from '../providers/yahoo';
import { kvGet, kvPut } from '../lib/kv-cache';

const TTL_OPEN_SECS = 15 * 60;
const TTL_CLOSED_SECS = 60 * 60;

/** Edge cache window for repeated identical history polls (s). */
const EDGE_MAX_AGE = 60;
const EDGE_CACHE_HEADERS = {
	'cache-control': `public, s-maxage=${EDGE_MAX_AGE}, stale-while-revalidate=${EDGE_MAX_AGE * 4}`
};

/** Minimal execution-context shape — only `waitUntil` is used (non-blocking writes). */
type ExecCtx = { waitUntil(promise: Promise<unknown>): void };

function historyTtl(): number {
	return isMarketOpen() ? TTL_OPEN_SECS : TTL_CLOSED_SECS;
}

function historyKey(symbol: string, range: string, interval: string): string {
	return `history/${symbol}/${range}/${interval}`;
}

/** Run `fn` over `items` with bounded concurrency (`limit` workers). */
async function mapLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
	let i = 0;
	const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
		while (i < items.length) await fn(items[i++]);
	});
	await Promise.all(workers);
}

export async function handleHistory(
	env: Env,
	symbol: string,
	search: URLSearchParams,
	ctx: ExecCtx
): Promise<Response> {
	const sym = symbol.toUpperCase();
	if (!/^[A-Z0-9.-]{1,10}$/.test(sym)) {
		return Response.json({ error: 'invalid symbol' }, { status: 400 });
	}
	// Whitelist range/interval — they're D1 PK components, so unrestricted
	// values would let an attacker bloat storage with arbitrary combos.
	const ALLOWED_RANGES = new Set(['1d', '5d', '1mo', '3mo', '6mo', '1y', '2y', '5y', 'ytd', 'max']);
	const ALLOWED_INTERVALS = new Set(['1d', '1wk', '1mo', '60m', '30m', '15m', '5m']);
	const range = ALLOWED_RANGES.has(search.get('range') || '') ? search.get('range')! : '1y';
	const interval = ALLOWED_INTERVALS.has(search.get('interval') || '') ? search.get('interval')! : '1d';
	const key = historyKey(sym, range, interval);
	const ttl = historyTtl();

	// --- L0: API_CACHE KV (global, best-effort) ---
	// Front-runs L1/L2 so cold regions skip the D1 read entirely; TTL mirrors
	// the D1 freshness window.
	const kvKey = `hist:${sym}:${range}:${interval}`;
	const kvCached = await kvGet<unknown[]>(env, kvKey);
	if (kvCached) return Response.json(kvCached, { headers: EDGE_CACHE_HEADERS });

	// --- L1: Cache API ---
	const l1 = await cacheGet<unknown[]>(key);
	if (l1) return Response.json(l1, { headers: EDGE_CACHE_HEADERS });

	// --- L2: D1 fresh ---
	const cutoffIso = new Date(Date.now() - ttl * 1000).toISOString();
	const dbRow = await env.DB
		.prepare(
			'SELECT candles FROM cached_history WHERE symbol = ? AND range = ? AND interval = ? AND updated_at > ?'
		)
		.bind(sym, range, interval, cutoffIso)
		.first<{ candles: string }>()
		.catch(() => null);

	if (dbRow) {
		try {
			const candles = JSON.parse(dbRow.candles);
			ctx.waitUntil(Promise.all([
				cachePut(key, candles, ttl).catch(() => {}),
				kvPut(env, kvKey, candles, ttl).catch(() => {})
			]));
			return Response.json(candles, { headers: EDGE_CACHE_HEADERS });
		} catch {}
	}

	// --- L3: Yahoo Finance ---
	try {
		const candles = await fetchYahooHistory(env, sym, range, interval);
		if (candles.length > 0) {
			ctx.waitUntil(
				Promise.all([
					cachePut(key, candles, ttl).catch(() => {}),
					kvPut(env, kvKey, candles, ttl).catch(() => {}),
					env.DB
						.prepare(
							`INSERT INTO cached_history (symbol, range, interval, candles, updated_at)
							VALUES (?, ?, ?, ?, ?)
							ON CONFLICT(symbol, range, interval) DO UPDATE SET
								candles = excluded.candles,
								updated_at = excluded.updated_at`
						)
						.bind(sym, range, interval, JSON.stringify(candles), new Date().toISOString())
						.run()
						.catch(() => {})
				])
			);
		}
		return Response.json(candles, { headers: EDGE_CACHE_HEADERS });
	} catch {
		// Stale D1 fallback
		const stale = await env.DB
			.prepare(
				'SELECT candles FROM cached_history WHERE symbol = ? AND range = ? AND interval = ?'
			)
			.bind(sym, range, interval)
			.first<{ candles: string }>()
			.catch(() => null);
		if (stale) {
			try {
				return Response.json(JSON.parse(stale.candles));
			} catch {}
		}
		return Response.json([]);
	}
}

/**
 * Prefetch 1y daily history for tracked symbols (those with fresh cached_quotes).
 * Called every 15 min from the cron to keep D1 `cached_history` warm so user
 * requests hit L2 instead of L3 (Yahoo). Limited to top 20 symbols to stay
 * within Worker CPU limits.
 */
export async function warmHistory(env: Env): Promise<void> {
	const cutoff = new Date(Date.now() - 15 * 60_000).toISOString();
	const quotes = await env.DB
		.prepare('SELECT DISTINCT symbol FROM cached_quotes WHERE updated_at > ?')
		.bind(cutoff)
		.all<{ symbol: string }>()
		.catch(() => null);
	if (!quotes?.results?.length) return;

	const symbols = quotes.results.slice(0, 20).map((r) => r.symbol);
	let warmed = 0;
	await mapLimit(symbols, 5, async (sym) => {
		const candles = await fetchYahooHistory(env, sym, '1y', '1d').catch(() => null);
		if (candles && candles.length > 0) {
			await env.DB
				.prepare(
					`INSERT INTO cached_history (symbol, range, interval, candles, updated_at)
					VALUES (?, '1y', '1d', ?, ?)
					ON CONFLICT(symbol, range, interval) DO UPDATE SET
						candles = excluded.candles, updated_at = excluded.updated_at`
				)
				.bind(sym, JSON.stringify(candles), new Date().toISOString())
				.run()
				.catch(() => {});
			warmed++;
		}
	});
	console.log(`[warmHistory] ${warmed}/${symbols.length} symbols warmed`);
}
