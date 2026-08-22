import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { queryKeys } from '$lib/queries/keys';
import { workerUrl, workerConfigured } from '$lib/server/worker';
import { issueAppToken } from '$lib/server/app-token';

/** Cap SSR prefetch so a slow Worker never blocks first byte. */
const TIMEOUT = 5000;

/**
 * SSR-prefetch notifications so /notifications (and the unread badge) render
 * with data on first paint. The page toggles between "unread" and "all" views,
 * and the unread key also feeds the global NotificationWatcher — so prefetch
 * BOTH. These queries use plain `createQuery` (NOT createAuthQuery), so the
 * keys carry NO `['auth', userId]` prefix: `['notifications','unread']` and
 * `['notifications','all']`.
 *
 * Like watchlist, the data lives on the Worker, so the prefetch mints a 15-min
 * app token the Worker accepts as `{ kind: 'clerk', sub: userId }`.
 */
export const load: PageServerLoad = async ({ locals }) => {
	const queryClient = makeQueryClient();
	const userId = locals.auth?.()?.userId;
	if (userId && workerConfigured()) {
		try {
			const token = await issueAppToken(userId);
			if (token) {
				const authz = { Authorization: `Bearer ${token}` };
				await Promise.all([
					queryClient.prefetchQuery({
						queryKey: queryKeys.notifications.unread(),
						queryFn: async () => {
							const res = await fetch(`${workerUrl()}/notifications?unread=true`, {
								headers: authz,
								signal: AbortSignal.timeout(TIMEOUT)
							});
							if (!res.ok) throw new Error(`notifications unread ${res.status}`);
							return res.json();
						},
						staleTime: 60_000
					}),
					queryClient.prefetchQuery({
						queryKey: queryKeys.notifications.allItems(),
						queryFn: async () => {
							const res = await fetch(`${workerUrl()}/notifications?limit=50`, {
								headers: authz,
								signal: AbortSignal.timeout(TIMEOUT)
							});
							if (!res.ok) throw new Error(`notifications all ${res.status}`);
							return res.json();
						},
						staleTime: 60_000
					})
				]);
			}
		} catch {
			// server fetch failed or timed out — the client query retries
		}
	}
	return { queryClientState: dehydrate(queryClient) };
};
