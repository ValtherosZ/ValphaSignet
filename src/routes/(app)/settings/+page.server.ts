import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { queryKeys } from '$lib/queries/keys';

const TIMEOUT = 2500;

/**
 * SSR-prefetch notification preferences so the <NotificationPreferences />
 * child on /settings renders with data on first paint. The page itself mounts
 * no query; this primes the key its child reads.
 */
export const load: PageServerLoad = async ({ fetch, locals }) => {
	const queryClient = makeQueryClient();
	const userId = locals.auth?.()?.userId;
	if (userId) {
		try {
			await queryClient.prefetchQuery({
				queryKey: ['auth', userId, ...queryKeys.preferences.notifications()],
				queryFn: async () => {
					const res = await fetch('/api/notification-preferences', {
						signal: AbortSignal.timeout(TIMEOUT)
					});
					if (!res.ok) throw new Error(`prefs ${res.status}`);
					return res.json();
				},
				staleTime: 30_000
			});
		} catch {
			// server fetch failed or timed out — the client query retries from scratch
		}
	}
	return { queryClientState: dehydrate(queryClient) };
};
