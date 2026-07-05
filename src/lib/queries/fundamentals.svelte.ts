import { createQuery } from '@tanstack/svelte-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { queryKeys } from '$lib/queries/keys';
import type { FundamentalData } from '$lib/db/types';

export type FundamentalsMap = Record<string, FundamentalData>;

/**
 * Fetch the latest `FundamentalData` row for each requested symbol from the
 * SvelteKit BFF (`/api/fundamentals?symbols=...`), which proxies Supabase
 * `fundamental_data` via `getLatestFundamentals`. Returns a `symbol → row` map.
 */
export async function fetchFundamentals(symbols: string[]): Promise<FundamentalsMap> {
	if (symbols.length === 0) return {};
	const res = await fetch(`/api/fundamentals?symbols=${symbols.map(encodeURIComponent).join(',')}`);
	if (!res.ok) return {};
	const data = (await res.json()) as FundamentalsMap | FundamentalsMap[];
	return Array.isArray(data) ? Object.fromEntries(data.map((r) => [r.symbol, r])) : data ?? {};
}

/**
 * Reactive fundamentals query. Takes a symbol accessor (so it tracks a
 * `$derived` array, e.g. watchlist symbols) and re-fetches when the set
 * changes. Not auth-scoped on the server (market data is public) but gated on
 * a signed-in user to avoid fetching for anonymous visitors — mirrors
 * `useQuotes`.
 *
 * MUST be called during a component's initialization.
 */
export function useFundamentals(getSymbols: () => string[]) {
	const auth = useAuth();
	return createQuery<FundamentalsMap>(() => {
		const symbols = [...new Set(getSymbols())].sort();
		return {
			queryKey: [...queryKeys.analytics.all, 'fundamentals', symbols] as const,
			queryFn: async () => {
				if (symbols.length === 0 || !auth.isSignedIn) return {};
				return fetchFundamentals(symbols);
			},
			enabled: symbols.length > 0,
			staleTime: 5 * 60_000,
			retry: 1,
			placeholderData: (prev: FundamentalsMap | undefined) => prev
		};
	});
}
