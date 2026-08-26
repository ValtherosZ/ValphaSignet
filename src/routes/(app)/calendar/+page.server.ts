import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { queryKeys } from '$lib/queries/keys';
import { startOfMonth, endOfMonth, startOfWeek, endOfWeek, format } from 'date-fns';

// Economic calendar is Worker-cached and fast — worth waiting for. Earnings
// goes to Finnhub and can take seconds cold; cap it well under the economic
// budget so first paint never blocks on it (the client query + dimmed-grid
// loading state take over past this point).
const ECO_TIMEOUT = 5000;
const EARNINGS_TIMEOUT = 1500;

/**
 * SSR-prefetch the economic + earnings calendars so /calendar renders with
 * data on first paint. Recomputes the page's default month-grid window
 * (view='month', cursor=now) so the prefetched earnings key matches exactly
 * what `earningsCalendarQueryOptions(from, to)` produces client-side.
 */
export const load: PageServerLoad = async ({ fetch }) => {
	const queryClient = makeQueryClient();
	const cursor = new Date();
	const from = format(startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 }), 'yyyy-MM-dd');
	const to = format(endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }), 'yyyy-MM-dd');

	try {
		await Promise.all([
			// Economic calendar — default impact='all', currency='all' (non-auth key).
			queryClient.prefetchQuery({
				queryKey: [...queryKeys.calendar.economic(), 'all', 'all'],
				queryFn: async () => {
					const res = await fetch('/api/economic-calendar', {
						signal: AbortSignal.timeout(ECO_TIMEOUT)
					});
					if (!res.ok) return [];
					return res.json();
				},
				staleTime: 5 * 60_000
			}),
			// Earnings calendar — default month window (non-auth key).
			queryClient.prefetchQuery({
				queryKey: queryKeys.calendar.earnings(from, to),
				queryFn: async () => {
					const res = await fetch(`/api/finnhub/earnings-calendar?from=${from}&to=${to}`, {
						signal: AbortSignal.timeout(EARNINGS_TIMEOUT)
					});
					if (!res.ok) return [];
					const data = await res.json();
					return (data as { earnings?: unknown[] })?.earnings ?? [];
				},
				staleTime: 60_000
			})
		]);
	} catch {
		// server fetch failed or timed out — the client query retries from scratch
	}
	return { queryClientState: dehydrate(queryClient) };
};
