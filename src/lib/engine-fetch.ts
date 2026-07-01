/**
 * Direct-to-engine fetch helpers (browser path).
 *
 * When `VITE_WORKER_URL` is set, the client calls the Cloudflare Worker
 * gateway (`${VITE_WORKER_URL}/quotes/batch`) directly with a Clerk session
 * JWT as the bearer token — skipping the BFF hop for hot data. Otherwise it
 * falls back to the same-origin Rust engine at `/engine/quotes/batch` (via
 * the `vercel.json` rewrite). Both backends return the identical wire shape.
 *
 * These helpers live OUTSIDE `clerk.svelte.ts` on purpose: they never call
 * Svelte `getContext` (which must run at component init). Callers obtain the
 * token via `useAuth().getToken()` (called at init) and pass it in here.
 */
import type { Quote, QuotesResponse } from './queries/portfolio.svelte';

/** Engine `CachedQuote` wire shape (snake_case, as serialized by Rust/serde). */
export interface EngineQuoteWire {
	symbol: string;
	price: number;
	change: number;
	change_percent: number;
	high: number;
	low: number;
	open: number;
	previous_close: number;
	updated_at?: string;
}

/** Engine `GET /quotes/batch` response. */
export interface EngineBatchResponse {
	fresh: EngineQuoteWire[];
	stale: EngineQuoteWire[];
	missing: string[];
}

function wireToQuote(q: EngineQuoteWire, stale: boolean): Quote {
	return {
		symbol: q.symbol,
		price: q.price,
		change: q.change,
		changePercent: q.change_percent,
		high: q.high,
		low: q.low,
		open: q.open,
		previousClose: q.previous_close,
		...(stale ? { _stale: true } : {})
	};
}

/**
 * Convert the engine's batch response into the camelCase `symbol -> Quote` map
 * the UI consumes (matching the shape the BFF `/api/quotes` returns). Fresh
 * entries win over stale for the same symbol; stale entries are flagged with
 * `_stale: true` so callers can render a "last-known" indicator.
 */
export function engineBatchToQuotes(data: EngineBatchResponse): QuotesResponse {
	const out: QuotesResponse = {};
	for (const q of data.fresh ?? []) out[q.symbol] = wireToQuote(q, false);
	for (const q of data.stale ?? []) if (!out[q.symbol]) out[q.symbol] = wireToQuote(q, true);
	return out;
}

/**
 * Fetch batch quotes directly (Worker gateway when `VITE_WORKER_URL` is set,
 * else the Rust engine) using a Clerk JWT bearer. Throws on non-2xx so
 * callers can fall back to the BFF aggregator.
 */
export async function fetchEngineQuotes(
	symbols: string[],
	token: string
): Promise<QuotesResponse> {
	if (symbols.length === 0) return {};
	const params = `symbols=${encodeURIComponent(symbols.join(','))}`;
	const workerUrl = import.meta.env.VITE_WORKER_URL;
	const url = workerUrl ? `${workerUrl}/quotes/batch?${params}` : `/engine/quotes/batch?${params}`;
	const res = await fetch(url, {
		headers: { Authorization: `Bearer ${token}` }
	});
	if (!res.ok) throw new Error(`${workerUrl ? 'worker' : 'engine'} /quotes/batch returned ${res.status}`);
	return engineBatchToQuotes((await res.json()) as EngineBatchResponse);
}
