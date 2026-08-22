import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { queryKeys } from '$lib/queries/keys';
import { workerUrl, workerConfigured } from '$lib/server/worker';
import { issueAppToken } from '$lib/server/app-token';

/** Cap SSR prefetch so a slow Worker never blocks first byte. 5000ms covers
 * Worker cold-path latency; the client query refetches if this still aborts. */
const TIMEOUT = 5000;

/**
 * SSR-prefetch the watchlist so /watchlist renders with data on first paint
 * instead of firing `useWatchlist` post-hydration. The data lives on the Worker
 * (browser→Worker-direct on the live path to avoid Vercel cold starts), so the
 * prefetch mints a 15-min app token (signed with INTERNAL_API_SECRET + the
 * Clerk userId) the Worker accepts as `{ kind: 'clerk', sub: userId }`. The key
 * mirrors `useWatchlist` exactly: `['auth', userId, 'watchlist']`.
 */
export const load: PageServerLoad = async ({ locals }) => {
	const queryClient = makeQueryClient();
	const userId = locals.auth?.()?.userId;
	if (userId && workerConfigured()) {
		try {
			const token = await issueAppToken(userId);
			if (token) {
				await queryClient.prefetchQuery({
					queryKey: ['auth', userId, ...queryKeys.watchlist.all],
					queryFn: async () => {
						const res = await fetch(`${workerUrl()}/watchlist`, {
							headers: { Authorization: `Bearer ${token}` },
							signal: AbortSignal.timeout(TIMEOUT)
						});
						if (!res.ok) throw new Error(`watchlist ${res.status}`);
						return res.json();
					},
					staleTime: 60_000
				});
			}
		} catch {
			// server fetch failed or timed out — the client query retries
		}
	}
	return { queryClientState: dehydrate(queryClient) };
};
