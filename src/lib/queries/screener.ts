import { queryOptions } from '@tanstack/svelte-query';
import { queryKeys } from './keys';
import { fetchEngineSectors } from '$lib/engine-fetch';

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
}

interface ScreenerSearchResponse {
	results: ScreenerResult[];
	error?: string;
}

async function fetchScreenerSearch(query: string, limit: number): Promise<ScreenerResult[]> {
	const q = query.trim();
	if (!q) return [];
	const res = await fetch(`/api/screener?q=${encodeURIComponent(q)}&limit=${limit}`);
	if (!res.ok) return [];
	const json: unknown = await res.json();
	if (!json || typeof json !== 'object') return [];
	const { results } = json as Partial<ScreenerSearchResponse>;
	return Array.isArray(results) ? results : [];
}

/**
 * Symbol-search query options. Disabled for empty input so the query stays
 * idle until the user types. 60s stale time mirrors the server-side cache.
 */
export function screenerSearchQueryOptions(query: string, limit = 8) {
	const q = query.trim();
	return queryOptions({
		queryKey: ['screener', 'search', q, limit],
		queryFn: () => fetchScreenerSearch(q, limit),
		enabled: q.length > 0,
		staleTime: 60_000,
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

export function sectorsQueryOptions(
	getToken: () => Promise<string | null>,
	enabled = true
) {
	return queryOptions({
		queryKey: queryKeys.market.sectors(),
		queryFn: async () => {
			const token = await getToken();
			if (!token) throw new Error('Not authenticated');
			return fetchEngineSectors(token);
		},
		enabled,
		staleTime: 60_000,
		retry: 1
	});
}
