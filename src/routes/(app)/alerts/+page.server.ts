import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { queryKeys } from '$lib/queries/keys';

// SSR prefetch uses SvelteKit's fetch (cookie-forwarding + dedup) — the
// api-client SDK's bff() transport is browser-only by design.
const TIMEOUT = 5000;

async function getJson(fetcher: typeof fetch, url: string) {
	const res = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT) });
	if (!res.ok) throw new Error(`${url} ${res.status}`);
	return res.json();
}

/**
 * SSR-prefetch alert rules + subscription status so /alerts renders with data
 * on first paint. Mirrors the dashboard load pattern.
 */
export const load: PageServerLoad = async ({ fetch, locals }) => {
	const queryClient = makeQueryClient();
	const userId = locals.auth?.()?.userId;
	if (userId) {
		try {
			await Promise.all([
				queryClient.prefetchQuery({
					queryKey: ['auth', userId, ...queryKeys.alerts.rules()],
					queryFn: () => getJson(fetch, '/api/alert-rules'),
					staleTime: 30_000
				}),
				queryClient.prefetchQuery({
					queryKey: ['auth', userId, ...queryKeys.subscription.status()],
					queryFn: () => getJson(fetch, '/api/subscription'),
					staleTime: 60_000
				})
			]);
		} catch {
			// server fetch failed or timed out — the client query retries from scratch
		}
	}
	return { queryClientState: dehydrate(queryClient) };
};
