import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { marketNewsQueryOptions, loadMarketNews } from '$lib/queries/news';
import { withSsrTimeout } from '$lib/server/ssr-timeout';
import { queryKeys } from '$lib/queries/keys';
import type { PortfolioResponse } from '$lib/queries/portfolio.svelte';

/**
 * NOTE: SSR prefetchers use SvelteKit's `fetch` (event-provided) on purpose —
 * it forwards cookies + dedupes with the client. The api-client SDK's bff()
 * uses global fetch and is browser-only by design.
 * Cap the SSR portfolio prefetch so a slow gateway never blocks first byte.
 * 4000ms (matches the news budget): warm BFF is 200-300ms. A Hobby cold
 * start (function boot + Supabase roundtrips + the 2.5s embedded-quotes
 * race inside /api/assets) can blow past the old 2s cap — aborting at 2s
 * guaranteed an empty first paint on every cold start. A visible skeleton
 * at ~4s still beats a frozen click for up to 5s. */
const PORTFOLIO_PREFETCH_TIMEOUT_MS = 4000;

export const load: PageServerLoad = async ({ fetch, locals }) => {
	const queryClient = makeQueryClient();

	// News and portfolio prefetch in PARALLEL — the page load waits for
	// max(news, portfolio), not their sum. News limit 50 mirrors the shared
	// client key (dashboard card + BreakingNewsBanner): the SSR prefetch seeds
	// the ONE query both consume; the card slices 6 client-side.
	const userId = locals.auth?.()?.userId;
	await Promise.all([
		queryClient
			.prefetchQuery({
				queryKey: marketNewsQueryOptions(50).queryKey,
				queryFn: () =>
					withSsrTimeout(loadMarketNews(50, fetch), 4_000, 'dashboard-market-news'),
				staleTime: marketNewsQueryOptions(50).staleTime
			})
			.catch(() => {
				// server fetch failed — the client query will retry from scratch
			}),
		// SSR-prefetch the portfolio. `/api/assets` already embeds last-known
		// quotes (it races getWorkerQuotes against a 2.5s cap), so this single
		// prefetch lands BOTH the holdings and their prices in the initial HTML.
		// The dashboard renders with data on first paint instead of waiting for a
		// post-hydration portfolio fetch + quote fetch waterfall. The key mirrors
		// `usePortfolio` exactly: `['auth', userId, 'portfolio', 'assets']`.
		userId
			? queryClient
					.prefetchQuery({
						queryKey: ['auth', userId, ...queryKeys.portfolio.assets()],
						queryFn: async () => {
							const res = await fetch('/api/assets', {
								signal: AbortSignal.timeout(PORTFOLIO_PREFETCH_TIMEOUT_MS)
							});
							if (!res.ok) throw new Error(`portfolio fetch ${res.status}`);
							return (await res.json()) as PortfolioResponse;
						},
						staleTime: 30_000
					})
					.catch(() => {
						// server fetch failed or timed out — the client query retries
					})
			: Promise.resolve()
	]);

	return { queryClientState: dehydrate(queryClient) };
};
