import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { queryKeys } from '$lib/queries/keys';
import { loadBalanceEntries } from '$lib/queries/balance-entries';
import { withSsrTimeout } from '$lib/server/ssr-timeout';

/**
 * SSR-prefetch balance entries so /account-balance renders with data on first
 * paint. `loadBalanceEntries(fetch)` already takes a fetch arg (best template
 * for the dashboard-style pattern). Portfolio.cash is already cached by the
 * dashboard load, so only the ledger is fetched here.
 */
export const load: PageServerLoad = async ({ fetch, locals }) => {
	const queryClient = makeQueryClient();
	const userId = locals.auth?.()?.userId;
	if (userId) {
		try {
			await queryClient.prefetchQuery({
				queryKey: ['auth', userId, ...queryKeys.portfolio.balanceEntries()],
				queryFn: () => withSsrTimeout(loadBalanceEntries(fetch), 5_000, 'account-balance-entries'),
				staleTime: 30_000
			});
		} catch {
			// server fetch failed or timed out — the client query retries from scratch
		}
	}
	return { queryClientState: dehydrate(queryClient) };
};
