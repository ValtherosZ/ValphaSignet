import { queryOptions } from '@tanstack/svelte-query';
import { queryKeys } from './keys';
import { bff } from '$lib/api-client/index';

/**
 * Mirrors the `ScreenerResult` shape returned by `GET /api/screener?q=`
 * (parsed from the TradingView scanner). Kept client-side as a standalone
 * type so components don't need to import the server route.
 */
export interface ScreenerResult {
	symbol: string;
	name: string;
	price: number;
	change: number;
	changePercent: number;
	volume: number;
	marketCap: number | null;
	pe: number | null;
	pb: number | null;
	divYield: number | null;
	rsi: number | null;
	sector: string | null;
	industry: string | null;
	weekPerf: number | null;
	high52: number | null;
	low52: number | null;
	/** Primary listing exchange (e.g. `NASDAQ`, `TYO`) — set by TV rows and Yahoo-merged rows. */
	exchange?: string | null;
	/** Set on synthesized crypto rows (not returned by the stock screener). */
	__crypto?: boolean;
}

interface ScreenerSearchResponse {
	results: ScreenerResult[];
	error?: string;
}

async function fetchScreenerSearch(query: string, limit: number): Promise<ScreenerResult[]> {
	const q = query.trim();
	if (!q) return [];
	// SDK transport; graceful [] on failure (search semantics).
	try {
		const json = await bff<Partial<ScreenerSearchResponse>>(
			`/api/screener?q=${encodeURIComponent(q)}&limit=${limit}`
		);
		return Array.isArray(json.results) ? json.results : [];
	} catch {
		return [];
	}
}

/**
 * Symbol-search query options. Disabled until 2+ chars so single-character
 * typing doesn't fire a TradingView search (noise + wasted upstream calls).
 * 60s stale time mirrors the server-side cache.
 */
export function screenerSearchQueryOptions(query: string, limit = 8) {
	const q = query.trim();
	return queryOptions({
		queryKey: ['screener', 'search', q, limit],
		queryFn: () => fetchScreenerSearch(q, limit),
		enabled: q.length >= 2,
		staleTime: 300_000,
		retry: 1
	});
}

export interface SectorAggregate {
	sector: string;
	avgChangePercent: number;
	avgPe: number | null;
	totalMarketCap: number;
	stockCount: number;
	topStocks: { symbol: string; name: string; changePercent: number }[];
}

export function sectorsQueryOptions(enabled = true) {
	return queryOptions({
		queryKey: queryKeys.market.sectors(),
		queryFn: async () => {
			// Sectors are served from the BFF (`/api/screener?mode=sectors`) on
			// Vercel egress, NOT the edge gateway: TradingView's scanner blocks
			// Cloudflare Worker IPs, so the gateway `/sectors` path returns
			// empty from the Worker. Same aggregation logic, different egress.
			// SDK transport: ApiError replaces the hand-rolled unavailable errors.
			const json = await bff<{ sectors?: SectorAggregate[] }>('/api/screener?mode=sectors');
			if (!Array.isArray(json.sectors)) throw new Error('sector data unavailable');
			return json.sectors;
		},
		enabled,
		staleTime: 300_000,
		retry: 1
	});
}
