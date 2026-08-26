import { queryOptions } from '@tanstack/svelte-query';
import { queryKeys } from './keys';
import { bff } from '$lib/api-client/index';

export interface EarningsCalendarItem {
	symbol: string;
	name: string;
	date: string;
	time: 'BMO' | 'AMC' | null;
	epsEstimated: number | null;
	marketCap: number;
}

export function earningsCalendarQueryOptions(from: string, to: string) {
	return queryOptions({
		queryKey: queryKeys.calendar.earnings(from, to),
		queryFn: async () => {
			// SDK transport.
			const data = await bff<{ earnings?: EarningsCalendarItem[] }>(
				`/api/finnhub/earnings-calendar?from=${from}&to=${to}`
			);
			return data.earnings ?? [];
		},
		// A month window's earnings dates are effectively static the day they're
		// fetched — cache aggressively so month navigation revisits are instant
		// instead of paying a refetch (60s staleTime made every revisit after a
		// minute re-wait on Finnhub). Placeholder keeps the old month visible
		// (dimmed) while the new window loads.
		staleTime: 6 * 60 * 60_000,
		gcTime: 24 * 60 * 60_000,
		retry: 1,
		placeholderData: (prev: EarningsCalendarItem[] | undefined) => prev,
	});
}
