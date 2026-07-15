import { queryOptions } from '@tanstack/svelte-query';
import { queryKeys } from './keys';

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
			const res = await fetch(`/api/finnhub/earnings-calendar?from=${from}&to=${to}`);
			if (!res.ok) throw new Error('Failed to load earnings calendar');
			const data: unknown = await res.json();
			return (data as { earnings?: EarningsCalendarItem[] })?.earnings ?? [];
		},
		staleTime: 60_000,
		retry: 1,
		placeholderData: (prev: EarningsCalendarItem[] | undefined) => prev,
	});
}
