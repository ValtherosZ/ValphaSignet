import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { marketNewsQueryOptions, loadMarketNews } from '$lib/queries/news';
import { queryKeys } from '$lib/queries/keys';
import type { PortfolioResponse } from '$lib/queries/portfolio.svelte';

/** Cap the SSR portfolio prefetch so a slow gateway never blocks first byte. */
const PORTFOLIO_PREFETCH_TIMEOUT_MS = 2500;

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
