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
		staleTime: 60_000,
		retry: 1,
		placeholderData: (prev: EarningsCalendarItem[] | undefined) => prev,
	});
}
