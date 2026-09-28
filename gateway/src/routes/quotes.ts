/**
 * `GET /quotes/batch?symbols=AAPL,MSFT,...` — read-through batch quote fetch.
 *
 * Edge-native L1/L2/L3 cascade:
 *   - **L1** Workers Cache API (per-symbol, regional)
 *   - **L2** D1 `cached_quotes` (fresh-by-TTL, then stale within grace window)
 *   - **L3** Finnhub (DO-gated) for anything with no cached value at all
 *
 * Fetched rows are written back through L1 + L2. The response shape stays
 * stable for the existing browser quote client.
 *
 * Latency notes:
 *   - L2 is a SINGLE D1 query (fresh + stale partitioned in JS).
 *   - All write-through is non-blocking via `ctx.waitUntil`.
 *   - Batches up to BATCH_L1_LIMIT fan out per-symbol L1 lookups first (free);
 *     larger batches go straight to L2 (one D1 query beats N cache matches
 *     once the Workers subrequest budget is in play — see BATCH_L1_LIMIT).
 *   - The response is edge-cached for a few seconds so identical polls re-run
 *     the cascade only after the s-max-age elapses.
 */
import type { CachedQuote, Env, QuoteBatchResponse } from '../env';
import { cacheGet, cachePut, quoteKey } from '../cache';
import { readQuotes, upsertQuotes } from '../db';
import { quoteTtlSecondsFor, isCryptoSymbol, STALE_GRACE_MS } from '../market-hours';
import { fetchQuotes } from '../providers/finnhub';
import { fetchYahooQuotes } from '../providers/yahoo';

/** Max symbols per request — leaves headroom under the Finnhub rate limit. */
const MAX_SYMBOLS = 50;
/**
 * Batches up to this size do per-symbol L1 (Cache API) lookups first — free,
 * and it keeps steady-state 30s polls (the dominant per-user D1 cost when
 * L1 was skipped at >8 symbols) entirely off D1. Capped at 16 so a COLD
 * all-miss batch stays inside the Workers Free-plan subrequest budget:
 * N matches + 1 D1 + N fetches + N puts + 1 upsert = 3N+2 ≤ 50 → N ≤ 16
 * (exactly the old code's worst case, which skipped the N lookups). On the
 * paid plan (1,000 subrequests) this could simply be MAX_SYMBOLS.
 */
const BATCH_L1_LIMIT = 16;
/** Edge cache window for repeated identical symbol-list polls (s). */
const EDGE_MAX_AGE = 10;
/**
 * Serving-path Yahoo fallback cap (mirrors the warm-path cap, f3633ea): a
 * cold batch with many unresolvable symbols must not fan out one Yahoo
 * chart-meta subrequest per symbol — especially now that clients escalate
 * their cold re-probe cadence, every probe would repeat the fan-out. Beyond
 * the cap, symbols stay missing and the next poll's cache hits serve them.
 */
const YAHOO_FALLBACK_CAP = 8;

const EDGE_CACHE_HEADERS = {
	'cache-control': `public, s-maxage=${EDGE_MAX_AGE}, stale-while-revalidate=${EDGE_MAX_AGE * 4}`
};

/** Minimal execution-context shape — only `waitUntil` is used (non-blocking writes). */
type ExecCtx = { waitUntil(promise: Promise<unknown>): void };

export async function handleQuotesBatch(
	env: Env,
	symbolsParam: string,
	ctx: ExecCtx
): Promise<Response> {
	const requested = parseSymbols(symbolsParam);
	if (requested.length === 0) {
		return Response.json({ error: 'missing symbols' }, { status: 400 });
	}
	if (requested.length > MAX_SYMBOLS) {
		return Response.json({ error: `max ${MAX_SYMBOLS} symbols` }, { status: 400 });
	}

	// Freshness is PER-ASSET-CLASS: stocks follow market hours (6h TTL when
	// closed) but crypto trades 24/7 (30s) — the old single quoteTtlSeconds()
	// classified night/weekend crypto D1 rows as fresh and served hours-old
	// prices, then backfilled them into L1 with the same wrong TTL.
	const ttlFor = (symbol: string) => quoteTtlSecondsFor(symbol);
	const now = Date.now();
	const fresh = new Map<string, CachedQuote>();
	const stale = new Map<string, CachedQuote>();
	// Last-resort tier: rows older than the stale-grace window. Kept (not
	// dropped) so a failed provider fetch can still serve a last-known price
	// instead of reporting the symbol missing — a Finnhub outage on a weekend
	// must never blank the dashboard when ANY cached row exists.
	const expired = new Map<string, CachedQuote>();

	// ----- L1: Cache API (per symbol, parallel) — skipped for large batches ---
	if (requested.length <= BATCH_L1_LIMIT) {
		const l1Hits = await Promise.all(
			requested.map(async (sym) => {
				const hit = await cacheGet<CachedQuote>(quoteKey(sym));
				if (!hit) return null;
				// Defense-in-depth: L1 expires by its put-time TTL, but verify
				// updated_at too so an entry written with a wrong TTL (pre-fix
				// stock-TTL crypto rows) can never serve as fresh.
				const ageMs = now - new Date(hit.updated_at).getTime();
				return ageMs <= ttlFor(sym) * 1000 ? ([sym, hit] as const) : null;
			})
		);
		for (const h of l1Hits) if (h) fresh.set(h[0], h[1]);
	}

	// ----- L2: D1 single query, partition fresh vs stale in JS ---------------
	// (was two sequential round-trips — readFreshQuotes + readStaleQuotes.)
	const l2Miss = requested.filter((s) => !fresh.has(s));
	if (l2Miss.length > 0) {
		const rows = await readQuotes(env.DB, l2Miss).catch(() => []);
		const l1Backfill: CachedQuote[] = [];
		for (const q of rows) {
			const ts = new Date(q.updated_at).getTime();
			if (ts > now - ttlFor(q.symbol) * 1000) {
				fresh.set(q.symbol, q);
				l1Backfill.push(q);
			} else if (now - ts < STALE_GRACE_MS) {
				stale.set(q.symbol, q);
			} else {
				expired.set(q.symbol, q);
			}
		}
		// Non-blocking write-through to L1 (per-asset TTL, matching the L3 path).
		if (l1Backfill.length > 0) {
			ctx.waitUntil(
				Promise.all(l1Backfill.map((q) => cachePut(quoteKey(q.symbol), q, ttlFor(q.symbol)).catch(() => {})))
			);
		}
	}

	// ----- L3: Provider fetch for symbols with NO cached value --------------
	const trulyMissing = requested.filter((s) => !fresh.has(s) && !stale.has(s));
	if (trulyMissing.length > 0) {
		// Split by asset type — stocks go to Finnhub, crypto goes to Yahoo.
		const stockMissing = trulyMissing.filter((s) => !isCryptoSymbol(s));
		const cryptoMissing = trulyMissing.filter((s) => isCryptoSymbol(s));

		const [finnhubResults, yahooResults] = await Promise.all([
			stockMissing.length > 0 ? fetchQuotes(env, stockMissing) : Promise.resolve(new Map<string, CachedQuote>()),
			cryptoMissing.length > 0 ? fetchYahooQuotes(env, cryptoMissing) : Promise.resolve(new Map<string, CachedQuote>())
		]);

		const fetched: CachedQuote[] = [];
		for (const q of finnhubResults.values()) {
			fresh.set(q.symbol, q);
			expired.delete(q.symbol);
			fetched.push(q);
		}
		for (const q of yahooResults.values()) {
			fresh.set(q.symbol, q);
			expired.delete(q.symbol);
			fetched.push(q);
		}

		// Yahoo fallback: Finnhub's free tier is US-only — international
		// listings (`7203.T`, `AIR.PA`) come back missing. Yahoo is free and
		// unbudgeted (chart-meta quote, no budget DO), so this only costs
		// subrequests for symbols nothing else could serve.
		const stillMissing = stockMissing.filter((s) => !fresh.has(s) && !stale.has(s));
		if (stillMissing.length > 0) {
			const yahooFallback = await fetchYahooQuotes(env, stillMissing.slice(0, YAHOO_FALLBACK_CAP));
			for (const q of yahooFallback.values()) {
				fresh.set(q.symbol, q);
				expired.delete(q.symbol);
				fetched.push(q);
			}
		}

		// Non-blocking write-through to L1 + D1.
		if (fetched.length > 0) {
			ctx.waitUntil(
				Promise.all([
					...fetched.map((q) => cachePut(quoteKey(q.symbol), q, quoteTtlSecondsFor(q.symbol)).catch(() => {})),
					upsertQuotes(env.DB, fetched).catch(() => {})
				])
			);
		}
	}

	// Provider-failed symbols that still have an expired cached row: serve it
	// as stale (client renders a last-known indicator) instead of missing.
	for (const [sym, q] of expired) {
		if (!fresh.has(sym) && !stale.has(sym)) stale.set(sym, q);
	}

	// ----- Build response (fresh wins over stale) ---------------------------
	const have = new Set<string>([...fresh.keys(), ...stale.keys()]);
	const missing = requested.filter((s) => !have.has(s));

	const body: QuoteBatchResponse = {
		fresh: requested.map((s) => fresh.get(s)).filter((v): v is CachedQuote => !!v),
		stale: requested
			.map((s) => stale.get(s))
			.filter((v): v is CachedQuote => !!v),
		missing
	};
	return Response.json(body, { headers: EDGE_CACHE_HEADERS });
}

function parseSymbols(param: string): string[] {
	const seen = new Set<string>();
	for (const raw of param.split(',')) {
		const s = raw.trim().toUpperCase();
		if (s) seen.add(s);
	}
	return [...seen];
}
