import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { queryKeys } from '$lib/queries/keys';
import { loadBalanceEntries } from '$lib/queries/balance-entries';
import { withSsrTimeout } from '$lib/server/ssr-timeout';

/** Cap SSR prefetch so a slow backend never blocks first byte. */
const TIMEOUT = 5000;

/**
 * SSR-prefetch the wallet page's data (portfolio incl. cash + balance
 * entries) so /wallet renders populated on first paint instead of skeleton →
 * flash → content. Mirrors the dashboard/account-balance loads: makeQueryClient
 * → prefetchQuery → dehydrate. Keys match what usePortfolio/useBalanceEntries
 * read client-side (auth-prefixed via locals auth).
 */
export const load: PageServerLoad = async ({ fetch, locals }) => {
	const queryClient = makeQueryClient();
	const userId = locals.auth?.()?.userId;
	if (userId) {
		try {
			await Promise.all([
				queryClient.prefetchQuery({
					queryKey: ['auth', userId, ...queryKeys.portfolio.assets()],
					queryFn: async () => {
						const res = await fetch('/api/assets', { signal: AbortSignal.timeout(TIMEOUT) });
						if (!res.ok) throw new Error(`assets ${res.status}`);
						return res.json();
					},
					staleTime: 60_000
				}),
				queryClient.prefetchQuery({
					queryKey: ['auth', userId, ...queryKeys.portfolio.balanceEntries()],
					queryFn: () => withSsrTimeout(loadBalanceEntries(fetch), 5_000, 'wallet-balance-entries'),
					staleTime: 60_000
				})
			]);
		} catch {
			// server fetch failed or timed out — the client query retries from scratch
		}
	}
	return { queryClientState: dehydrate(queryClient) };
};
