/**
 * Finnhub client — the only upstream provider at the edge (Yahoo fallback was
 * intentionally dropped). All calls go through the global budget DO so the
 * warm cron and user serving share one Finnhub quota.
 *
 * Wire shape mirrors the BFF's direct fetch (`src/lib/server/warm.ts`) and the
 * engine's `quote_batch`. Quotes: `GET /quote?symbol=`. Candles: always-fresh
 * `GET /stock/candle` (no cache — matches `engine/src/routes/candles.rs`).
 */
import type { CachedQuote, Env } from '../env';

const FINNHUB_BASE = 'https://finnhub.io/api/v1';
const ACQUIRE_TIMEOUT_MS = 15_000;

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
export async function withBudget<T>(env: Env, fn: () => Promise<T>): Promise<T | null> {
	const stub = budgetStub(env);
	for (let attempt = 0; attempt < 4; attempt++) {
		let acquired = false;
		try {
			const acq = await Promise.race([
				stub.fetch('https://budget/acquire', { method: 'POST' }),
				sleep(ACQUIRE_TIMEOUT_MS).then(() => null)
			]);
			if (!acq || acq.status === 429) {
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

/** Fetch one quote via Finnhub, budget-gated. `null` on any failure. */
export async function fetchQuote(env: Env, symbol: string): Promise<CachedQuote | null> {
	if (!env.FINNHUB_API_KEY) return null;
	return withBudget(env, async () => {
		const url = `${FINNHUB_BASE}/quote?symbol=${encodeURIComponent(symbol)}&token=${env.FINNHUB_API_KEY}`;
		const res = await fetch(url, { cf: { cacheTtl: 0 } });
		if (!res.ok) return null;
		const d = (await res.json()) as Partial<FinnhubQuote>;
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
	});
}

/** Fetch many quotes (concurrency is governed by the budget DO). */
export async function fetchQuotes(env: Env, symbols: string[]): Promise<Map<string, CachedQuote>> {
	const out = new Map<string, CachedQuote>();
	const results = await Promise.allSettled(symbols.map((s) => fetchQuote(env, s)));
	for (const r of results) {
		if (r.status === 'fulfilled' && r.value) out.set(r.value.symbol, r.value);
	}
	return out;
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
		const res = await fetch(url, { cf: { cacheTtl: 0 } });
		if (!res.ok) return null;
		const d = (await res.json()) as FinnhubCandle & { s?: string };
		if (d.s === 'no_data' || !d.c?.length) return null;
		return d;
	});
}
