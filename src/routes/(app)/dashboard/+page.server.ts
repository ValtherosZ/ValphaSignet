import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { marketNewsQueryOptions, loadMarketNews } from '$lib/queries/news';
import { queryKeys } from '$lib/queries/keys';
import type { PortfolioResponse } from '$lib/queries/portfolio.svelte';

/**
 * NOTE: SSR prefetchers use SvelteKit's `fetch` (event-provided) on purpose —
 * it forwards cookies + dedupes with the client. The api-client SDK's bff()
 * uses global fetch and is browser-only by design.
 * Cap the SSR portfolio prefetch so a slow gateway never blocks first byte.
 * 5000ms: warm BFF is 200-300ms, but a Hobby cold start (function boot +
 * Supabase roundtrips) can exceed the old 2500ms — aborting there wasted the
 * prefetch and forced a full client-side refetch on every cold page load. */
const PORTFOLIO_PREFETCH_TIMEOUT_MS = 5000;

export const load: PageServerLoad = async ({ fetch, locals }) => {
	const queryClient = makeQueryClient();
	try {
		const opts = marketNewsQueryOptions(6);
		await queryClient.prefetchQuery({
			queryKey: opts.queryKey,
			queryFn: () => loadMarketNews(6, fetch),
			staleTime: opts.staleTime
		});
	} catch {
		// server fetch failed — the client query will retry from scratch
	}

	// SSR-prefetch the portfolio. `/api/assets` already embeds last-known
	// quotes (it races getWorkerQuotes against an 800ms cap), so this single
	// prefetch lands BOTH the holdings and their prices in the initial HTML.
	// The dashboard renders with data on first paint instead of waiting for a
	// post-hydration portfolio fetch + quote fetch waterfall. The key mirrors
	// `usePortfolio` exactly: `['auth', userId, 'portfolio', 'assets']`.
	const userId = locals.auth?.()?.userId;
	if (userId) {
		try {
			await queryClient.prefetchQuery({
				queryKey: ['auth', userId, ...queryKeys.portfolio.assets()],
				queryFn: async () => {
					const res = await fetch('/api/assets', {
						signal: AbortSignal.timeout(PORTFOLIO_PREFETCH_TIMEOUT_MS)
					});
					if (!res.ok) throw new Error(`portfolio fetch ${res.status}`);
					return (await res.json()) as PortfolioResponse;
				},
				staleTime: 30_000
			});
		} catch {
			// server fetch failed or timed out — the client query retries
		}
	}

	return { queryClientState: dehydrate(queryClient) };
};
