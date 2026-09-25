import type { PageServerLoad } from './$types';
import { redirect } from '@sveltejs/kit';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { queryKeys } from '$lib/queries/keys';
import { DEFAULT_BENCHMARK } from '$lib/analytics/benchmark';
import { getSubscriptionStatus } from '$lib/db/user-profiles';
import { withSsrTimeout } from '$lib/server/ssr-timeout';

/** Cap SSR prefetch so a slow backend never blocks first byte. */
const TIMEOUT = 5000;
const BENCH_HOURS = 365 * 24 + 24;

/**
 * SSR-prefetch the equity curve + benchmark so /analytics renders with data on
 * first paint instead of firing useEquityCurve/useBenchmark post-hydration.
 * Mirrors the dashboard load: makeQueryClient → prefetchQuery → dehydrate.
 */
export const load: PageServerLoad = async ({ fetch, locals }) => {
	const queryClient = makeQueryClient();
	const userId = locals.auth?.()?.userId;
	if (userId) {
		// Analytics is an Investor-tier feature — redirect non-investors to pricing.
		// Fail-closed: a timed-out tier check redirects to pricing rather than
		// briefly unlocking a paid surface during a DB stall.
		const tier = await withSsrTimeout(getSubscriptionStatus(userId), 4_000, 'analytics-tier').catch(() => 'free');
		if (tier !== 'investor') {
			throw redirect(303, '/pricing?locked=analytics');
		}
		try {
			await Promise.all([
				queryClient.prefetchQuery({
					queryKey: ['auth', userId, ...queryKeys.portfolio.equity()],
					queryFn: async () => {
						const res = await fetch('/api/equity', { signal: AbortSignal.timeout(TIMEOUT) });
						if (!res.ok) throw new Error(`equity ${res.status}`);
						return res.json();
					},
					staleTime: 60_000
				}),
				queryClient.prefetchQuery({
					queryKey: queryKeys.analytics.benchmark(DEFAULT_BENCHMARK, BENCH_HOURS),
					queryFn: async () => {
						const res = await fetch(
							`/api/price-history?symbol=${DEFAULT_BENCHMARK}&hours=${BENCH_HOURS}`,
							{ signal: AbortSignal.timeout(TIMEOUT) }
						);
						if (!res.ok) return [];
						const data = await res.json();
						return Array.isArray(data) ? data : [];
					},
					staleTime: 6 * 60 * 60_000
				})
			]);
		} catch {
			// server fetch failed or timed out — the client query retries from scratch
		}
	}
	return { queryClientState: dehydrate(queryClient) };
};
