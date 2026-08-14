/**
 * Edge-gateway quote fetch helpers (browser path).
 *
 * The client calls the Cloudflare Worker gateway
 * (`${VITE_WORKER_URL}/quotes/batch`) directly with a Clerk session JWT as
 * the bearer token, skipping the BFF hop for hot data. The gateway verifies
 * the JWT locally (RS256/JWKS) — see `gateway/src/auth.ts`.
 *
 * These helpers live OUTSIDE `clerk.svelte.ts` on purpose: they never call
 * Svelte `getContext` (which must run at component init). Callers obtain the
 * token via `useAuth().getToken()` (called at init) and pass it in here.
 */
import type { Quote, QuotesResponse } from './queries/portfolio.svelte';

/** Gateway quote wire shape (legacy type name retained for compatibility). */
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

/** Gateway `GET /quotes/batch` response. */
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
 * Convert the gateway's batch response into the camelCase `symbol -> Quote` map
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
 * Fetch batch quotes from the edge gateway (`${VITE_WORKER_URL}/quotes/batch`)
 * using a Clerk JWT bearer. Throws on non-2xx (or if the gateway isn't
 * configured) so TanStack `retry` / error states surface in the UI.
 */
export async function fetchEngineQuotes(
	symbols: string[],
	token: string
): Promise<QuotesResponse> {
	if (symbols.length === 0) return {};
	const workerUrl = import.meta.env.VITE_WORKER_URL;
	if (!workerUrl) throw new Error('VITE_WORKER_URL not configured');
	const url = `${workerUrl}/quotes/batch?symbols=${encodeURIComponent(symbols.join(','))}`;
	const res = await fetch(url, {
		headers: { Authorization: `Bearer ${token}` },
		signal: AbortSignal.timeout(8000)
	});
	if (!res.ok) throw new Error(`worker /quotes/batch returned ${res.status}`);
	return engineBatchToQuotes((await res.json()) as EngineBatchResponse);
}

/** Gateway `GET /sectors` response (sector performance aggregates). */
export type EngineSectorsResponse = Array<{
	sector: string;
	avgChangePercent: number;
	avgPe: number | null;
	totalMarketCap: number;
	stockCount: number;
	topStocks: { symbol: string; name: string; changePercent: number }[];
}>;

/**
 * Fetch sector performance from the edge gateway (`${VITE_WORKER_URL}/sectors`)
 * using a Clerk JWT bearer. Throws on non-2xx so TanStack retry surfaces errors.
 */
export async function fetchEngineSectors(token: string): Promise<EngineSectorsResponse> {
	const workerUrl = import.meta.env.VITE_WORKER_URL;
	if (!workerUrl) throw new Error('VITE_WORKER_URL not configured');
	const res = await fetch(`${workerUrl}/sectors`, {
		headers: { Authorization: `Bearer ${token}` },
		signal: AbortSignal.timeout(8000)
	});
	if (!res.ok) throw new Error(`worker /sectors returned ${res.status}`);
	return (await res.json()) as EngineSectorsResponse;
}
