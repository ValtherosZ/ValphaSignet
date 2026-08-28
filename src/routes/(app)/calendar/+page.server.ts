import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { queryKeys } from '$lib/queries/keys';

// Economic calendar is Worker-cached and fast (kept warm by the
// /api/cron/warm-economic cron every 4h, just ahead of the cache TTL) —
// worth waiting for. Earnings is client-only: the Finnhub route caches in a
// per-lambda Map, so cold SSR prefetches routinely blew the old 1.5s cap,
// wasted the wait, and still refetched client-side. The page's dimmed-grid
// loading state covers the client fetch instead.
const ECO_TIMEOUT = 5000;

/**
 * SSR-prefetch the economic calendar so /calendar renders with data on
 * first paint. Earnings loads client-side with its own loading state.
 */
export const load: PageServerLoad = async ({ fetch }) => {
	const queryClient = makeQueryClient();

	try {
		await queryClient.prefetchQuery({
			// Economic calendar — default impact='all', currency='all' (non-auth key).
			queryKey: [...queryKeys.calendar.economic(), 'all', 'all'],
			queryFn: async () => {
				const res = await fetch('/api/economic-calendar', {
					signal: AbortSignal.timeout(ECO_TIMEOUT)
				});
				if (!res.ok) return [];
				return res.json();
			},
			staleTime: 5 * 60_000
		});
	} catch {
		// server fetch failed or timed out — the client query retries from scratch
	}
	return { queryClientState: dehydrate(queryClient) };
};
