import { queryOptions } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/queries/keys';
import { POLL } from '$lib/config/polling';

export interface RecommendationBuckets {
	symbol: string;
	period: string | null;
	strongBuy: number;
	buy: number;
	hold: number;
	sell: number;
	strongSell: number;
	total: number;
	/** Monthly consensus trend (oldest→newest), score on the 1–5 scale. */
	trend?: { period: string; score: number; total: number }[];
}

export async function loadRecommendations(
	symbol: string,
	fetchFn: typeof fetch = fetch
): Promise<RecommendationBuckets> {
	const res = await fetchFn(`/api/finnhub/recommendations?symbol=${encodeURIComponent(symbol)}`, { signal: AbortSignal.timeout(10_000) });
	if (!res.ok) {
		throw new Error(`Failed to load recommendations for ${symbol}`);
	}
	return (await res.json()) as RecommendationBuckets;
}

export function recommendationsQueryOptions(symbol: string) {
	return queryOptions({
		queryKey: queryKeys.recommendations.bySymbol(symbol),
		queryFn: () => loadRecommendations(symbol),
		staleTime: POLL.news,
		retry: 1,
	});
}
