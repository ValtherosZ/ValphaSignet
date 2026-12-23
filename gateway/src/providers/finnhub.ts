/**
 * Finnhub client — the only upstream provider at the edge (Yahoo fallback was
 * intentionally dropped). All calls go through the global budget DO so the
 * warm cron and user serving share one Finnhub quota.
 *
 * Wire shape mirrors the BFF's direct fetch (`src/lib/server/warm.ts`).
 * Quotes: `GET /quote?symbol=`. Candles: always-fresh `GET /stock/candle`.
 */
import type { CachedQuote, Env, NewsItem } from '../env';

const FINNHUB_BASE = 'https://finnhub.io/api/v1';
/** Warm/cron acquire timeout — generous, the warm can wait. */
const ACQUIRE_TIMEOUT_MS = 5_000;
/** Serving-path acquire timeout — fail fast to stale rather than long-tail. */
const ACQUIRE_TIMEOUT_MS_SERVING = 1_500;

function sleep(ms: number): Promise<void> {
	return new Promise((r) => setTimeout(r, ms));
}

/** Resolve the singleton budget DO stub. */
function budgetStub(env: Env): DurableObjectStub {
	const id = env.FINNHUB_BUDGET.idFromName('global');
	return env.FINNHUB_BUDGET.get(id);
}

/**
 * Run `fn` under the global budget: acquire (with bounded backoff on 429),
 * run, always release. Returns `null` if the budget was exhausted or `fn`
 * failed — callers (quotes cascade) treat that as a cache miss and serve
 * stale rather than erroring.
 */
export async function withBudget<T>(
	env: Env,
	fn: () => Promise<T>,
	acquireTimeoutMs = ACQUIRE_TIMEOUT_MS
): Promise<T | null> {
	const stub = budgetStub(env);
	// 2 attempts (was 4): inside ctx.waitUntil chains the extra passes could
	// exceed the invocation's wall time, and the warm cron caps its own
	// fetchQuotes retries at 2 anyway — aligning avoids double-budgeting a
	// starved window.
	for (let attempt = 0; attempt < 2; attempt++) {
		let acquired = false;
		try {
			const acq = await Promise.race([
				// `deadline` tells the DO when THIS caller stops waiting — its
				// drain drops expired waiters without granting, so a lost race
				// here can no longer leak the slot+token the grant would have
				// consumed (the caller never releases what it never saw).
				stub.fetch(`https://budget/acquire?deadline=${Date.now() + acquireTimeoutMs}`, {
					method: 'POST'
				}),
				sleep(acquireTimeoutMs).then(() => null)
			]);
			// Treat ANY non-200 (429 throttle, 5xx overload, 404 path drift) as
			// "not acquired" and back off. Previously only 429 was checked, so a
			// 500/404 from the DO silently bypassed the token bucket.
			if (!acq || acq.status !== 200) {
				const retry = Number(acq?.headers.get('Retry-After') ?? '1') * 1000;
				await sleep(retry + Math.random() * 200);
				continue;
			}
			acquired = true;
			return await fn();
		} catch {
			return null;
		} finally {
			if (acquired) {
				await stub.fetch('https://budget/release', { method: 'POST' }).catch(() => {});
			}
		}
	}
	return null;
}

interface FinnhubQuote {
	c: number; // current
	d: number; // change
	dp: number; // percent change
	h: number;
	l: number;
	o: number;
	pc: number; // previous close
}

/** Parse a Finnhub `/quote` payload into a `CachedQuote`, or `null`. */
function parseFinnhubQuote(symbol: string, d: Partial<FinnhubQuote>): CachedQuote | null {
	if (!d.c || d.c <= 0) return null;
	return {
		symbol,
		price: d.c,
		change: d.d ?? 0,
		change_percent: d.dp ?? 0,
		high: d.h ?? d.c,
		low: d.l ?? d.c,
		open: d.o ?? d.c,
		previous_close: d.pc ?? d.c,
		updated_at: new Date().toISOString()
	};
}

/** Timeout for an in-flight upstream Finnhub HTTP call. A stalled subrequest
 * would otherwise pin its budget token for the full ~30s Workers limit. */
const UPSTREAM_FETCH_TIMEOUT_MS = 4_000;

/** Raw Finnhub quote fetch (NO budget gate) — used by the batch path. */
async function fetchQuoteRaw(env: Env, symbol: string): Promise<CachedQuote | null> {
	const url = `${FINNHUB_BASE}/quote?symbol=${encodeURIComponent(symbol)}&token=${env.FINNHUB_API_KEY}`;
	const res = await fetch(url, { cf: { cacheTtl: 0 }, signal: AbortSignal.timeout(UPSTREAM_FETCH_TIMEOUT_MS) });
	if (!res.ok) return null;
	return parseFinnhubQuote(symbol, (await res.json()) as Partial<FinnhubQuote>);
}

/**
 * Fetch many quotes with ONE budget acquire/release round-trip (was 2N — an
 * acquire+release pair per symbol through the single-shard DO, which serializes).
 * The DO grants up to `n` tokens non-blocking; only `granted` HTTP calls fan
 * out, the rest stay "missing" (same outcome as today's per-call failures under
 * load). Defaults to the shorter serving-path timeout; the warm cron passes the
 * longer one explicitly.
 */
export async function fetchQuotes(
	env: Env,
	symbols: string[],
	opts: { acquireTimeoutMs?: number; retries?: number; retryDelayMs?: number } = {}
): Promise<Map<string, CachedQuote>> {
	const out = new Map<string, CachedQuote>();
	if (!env.FINNHUB_API_KEY || symbols.length === 0) return out;

	const stub = budgetStub(env);
	const timeout = opts.acquireTimeoutMs ?? ACQUIRE_TIMEOUT_MS_SERVING;
	const maxRetries = opts.retries ?? 0;
	const retryDelayMs = opts.retryDelayMs ?? 800;

	// Loop so patient callers (the warm cron) can wait out budget contention:
	// each pass re-acquires only still-missing symbols as the token bucket
	// refills. Serving callers pass retries:0 -> single attempt, fail-fast.
	let remaining = [...symbols];
	for (let attempt = 0; attempt <= maxRetries && remaining.length > 0; attempt++) {
		if (attempt > 0) await sleep(retryDelayMs);
	// Wrapped so a DO transport rejection / non-JSON body degrades to a failed
	// attempt (continue/retry) instead of rejecting `fetchQuotes` itself —
	// this function is called inside bare `ctx.waitUntil(handleWarm(...))`
	// chains, where an unhandled rejection kills the whole warm tick. (Only
	// the `finally` had survived an earlier edit, so the rejection went on
	// escaping: `/quotes/batch` answered 500 on a budget-DO restart even with
	// fresh rows in hand, and the browser's circuit breaker opened for two
	// minutes on that blip.)
	let granted = 0;
	try {
		const acq = await Promise.race([
			stub.fetch(`https://budget/acquire?n=${remaining.length}`, { method: 'POST' }),
			sleep(timeout).then(() => null)
		]);
		if (acq && acq.ok) {
			const body = (await acq.json().catch(() => null)) as { granted?: number } | null;
			granted = Math.max(0, Math.min(remaining.length, body?.granted ?? 0));
		}
		if (granted === 0) continue;

		const targets = remaining.slice(0, granted);
		const results = await Promise.allSettled(targets.map((s) => fetchQuoteRaw(env, s)));
		let ok = 0;
		for (const r of results) {
			if (r.status === 'fulfilled' && r.value) {
				out.set(r.value.symbol, r.value);
				ok += 1;
			}
		}
		// Failure visibility: fetchQuoteRaw returns null on ANY non-2xx,
		// so an upstream 429/5xx/outage was previously indistinguishable
		// from a budget skip in logs (the 2026-09-25 incident needed D1
		// forensics to even notice). One line per failed attempt.
		if (ok < granted) {
			console.warn(`[finnhub] attempt ${attempt}: ${ok}/${granted} fetched ok (${granted - ok} failed)`);
		}
	} catch (e) {
		// `granted` is left as it is: tokens granted before the throw are
		// released by the finally below.
		console.warn('[finnhub] budget acquire failed — attempt skipped:', e instanceof Error ? e.message : e);
	} finally {
		if (granted > 0) {
			await stub.fetch(`https://budget/release?n=${granted}`, { method: 'POST' }).catch(() => {});
		}
	}
	remaining = remaining.filter((s) => !out.has(s));
	}
	return out;
}

/** Market news for a Finnhub category, in the gateway's `NewsItem` shape. */
function mapFinnhubNews(raw: unknown): NewsItem {
	const n = (raw ?? {}) as Record<string, unknown>;
	return {
		headline: typeof n.headline === 'string' ? n.headline : '',
		source: typeof n.source === 'string' ? n.source : '',
		url: typeof n.url === 'string' ? n.url : '',
		image: typeof n.image === 'string' ? n.image : '',
		datetime: typeof n.datetime === 'number' ? n.datetime : null,
		summary: typeof n.summary === 'string' ? n.summary : '',
		related: typeof n.related === 'string' ? n.related : ''
	};
}

/**
 * Market news for a category (`general`, `forex`, …), budget-gated. Returns
 * null on budget contention, timeout or upstream failure — callers fall back
 * to what they cached.
 */
export async function fetchMarketNews(
	env: Env,
	category: string,
	acquireTimeoutMs = 1_500
): Promise<NewsItem[] | null> {
	if (!env.FINNHUB_API_KEY) return null;
	return withBudget(env, async () => {
		const res = await fetch(
			`${FINNHUB_BASE}/news?category=${encodeURIComponent(category)}&token=${env.FINNHUB_API_KEY}`,
			{ signal: AbortSignal.timeout(8_000) }
		);
		if (!res.ok) return null;
		const raw = (await res.json().catch(() => null)) as unknown;
		return Array.isArray(raw) ? raw.map(mapFinnhubNews) : [];
	}, acquireTimeoutMs);
}

export interface FinnhubCandle {
	t: number[];
	o: number[];
	h: number[];
	l: number[];
	c: number[];
	v: number[];
}

/** Always-fresh candles (no cache), budget-gated. Free-tier may restrict this. */
export async function fetchCandles(
	env: Env,
	symbol: string,
	resolution: string,
	from: number,
	to: number
): Promise<FinnhubCandle | null> {
	if (!env.FINNHUB_API_KEY) return null;
	return withBudget(env, async () => {
		const url =
			`${FINNHUB_BASE}/stock/candle?symbol=${encodeURIComponent(symbol)}&resolution=${resolution}` +
			`&from=${from}&to=${to}&token=${env.FINNHUB_API_KEY}`;
		const res = await fetch(url, { cf: { cacheTtl: 0 }, signal: AbortSignal.timeout(UPSTREAM_FETCH_TIMEOUT_MS) });
		if (!res.ok) return null;
		const d = (await res.json()) as FinnhubCandle & { s?: string };
		if (d.s === 'no_data' || !d.c?.length) return null;
		return d;
	}, ACQUIRE_TIMEOUT_MS_SERVING);
}
