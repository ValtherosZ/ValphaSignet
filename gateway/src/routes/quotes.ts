/**
 * `GET /quotes/batch?symbols=AAPL,MSFT,...` — read-through batch quote fetch.
 *
 * Port of the Rust engine's cascade (`engine/src/routes/quotes.rs`) onto
 * edge-native L1/L2:
 *   - **L1** Workers Cache API (per-symbol, regional)
 *   - **L2** D1 `cached_quotes` (fresh-by-TTL, then stale within grace window)
 *   - **L3** Finnhub (DO-gated) for anything with no cached value at all
 *
 * Fetched rows are written back through L1 + L2. Response shape matches the
 * engine's `QuoteBatchResponse` so the existing client (`engine-fetch.ts`)
 * consumes it unchanged.
 */
import type { CachedQuote, Env, QuoteBatchResponse } from '../env';
import { cacheGet, cachePut, quoteKey } from '../cache';
import { readFreshQuotes, readStaleQuotes, upsertQuotes } from '../db';
import { quoteTtlSeconds, STALE_GRACE_MS } from '../market-hours';
import { fetchQuotes } from '../providers/finnhub';

/** Max symbols per request — leaves headroom under the Finnhub rate limit. */
const MAX_SYMBOLS = 50;

export async function handleQuotesBatch(env: Env, symbolsParam: string): Promise<Response> {
	const requested = parseSymbols(symbolsParam);
	if (requested.length === 0) {
		return Response.json({ error: 'missing symbols' }, { status: 400 });
	}
	if (requested.length > MAX_SYMBOLS) {
		return Response.json({ error: `max ${MAX_SYMBOLS} symbols` }, { status: 400 });
	}

	const ttl = quoteTtlSeconds();
	const cutoffIso = new Date(Date.now() - ttl * 1000).toISOString();
	const fresh = new Map<string, CachedQuote>();
	const stale = new Map<string, CachedQuote>();

	// ----- L1: Cache API (per symbol, parallel) -------------------------
	const l1Hits = await Promise.all(
		requested.map(async (sym) => {
			const hit = await cacheGet<CachedQuote>(quoteKey(sym));
			return hit ? ([sym, hit] as const) : null;
		})
	);
	for (const h of l1Hits) if (h) fresh.set(h[0], h[1]);

	// ----- L2: D1 fresh --------------------------------------------------
	const l1Miss = requested.filter((s) => !fresh.has(s));
	if (l1Miss.length > 0) {
		const dbFresh = await readFreshQuotes(env.DB, l1Miss, cutoffIso).catch(() => []);
		// Write-through to L1 in parallel (best-effort).
		await Promise.all(
			dbFresh.map((q) => cachePut(quoteKey(q.symbol), q, ttl).catch(() => {}))
		);
		for (const q of dbFresh) fresh.set(q.symbol, q);
	}

	// ----- L2.5: D1 stale (within grace window) -------------------------
	const staleCandidates = requested.filter((s) => !fresh.has(s));
	if (staleCandidates.length > 0) {
		const dbStale = await readStaleQuotes(env.DB, staleCandidates).catch(() => []);
		const now = Date.now();
		for (const q of dbStale) {
			const age = now - new Date(q.updated_at).getTime();
			if (age < STALE_GRACE_MS) stale.set(q.symbol, q);
		}
	}

	// ----- L3: Finnhub (DO-gated) for symbols with NO cached value ------
	const trulyMissing = requested.filter((s) => !fresh.has(s) && !stale.has(s));
	const fetched: CachedQuote[] = [];
	if (trulyMissing.length > 0) {
		const got = await fetchQuotes(env, trulyMissing);
		for (const q of got.values()) {
			fresh.set(q.symbol, q);
			fetched.push(q);
		}
		// Write-through to L1 + D1 in parallel (best-effort).
		if (fetched.length > 0) {
			await Promise.all([
				...fetched.map((q) => cachePut(quoteKey(q.symbol), q, ttl).catch(() => {})),
				upsertQuotes(env.DB, fetched).catch(() => {})
			]);
		}
	}

	// ----- Build response (fresh wins over stale) -----------------------
	const have = new Set<string>([...fresh.keys(), ...stale.keys()]);
	const missing = requested.filter((s) => !have.has(s));

	const body: QuoteBatchResponse = {
		fresh: requested.map((s) => fresh.get(s)).filter((v): v is CachedQuote => !!v),
		stale: requested
			.map((s) => stale.get(s))
			.filter((v): v is CachedQuote => !!v),
		missing
	};
	return Response.json(body);
}

function parseSymbols(param: string): string[] {
	const seen = new Set<string>();
	for (const raw of param.split(',')) {
		const s = raw.trim().toUpperCase();
		if (s) seen.add(s);
	}
	return [...seen];
}
