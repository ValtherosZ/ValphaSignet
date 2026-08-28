import { queryOptions } from '@tanstack/svelte-query';
import { bff } from '$lib/api-client';

export interface DayImbalanceRow {
	symbol: string;
	name: string;
	price: number;
	change: number;
	changePercent: number;
	volume: number;
	relVolume: number | null;
	/** changePercent × relVolume — direction × conviction for the day. */
	score: number;
}

/**
 * Today's imbalance ranking from the screener (score = day change % ×
 * relative volume). Brief staleTime — intraday it refreshes; after the
 * close the BFF cache + SWR pin the session's ranking until tomorrow.
 */
export function dayImbalanceQueryOptions(side: 'buy' | 'sell') {
	return queryOptions({
		queryKey: ['screener', 'day-imbalance', side],
		queryFn: async (): Promise<DayImbalanceRow[]> => {
			const json = await bff<{ results?: DayImbalanceRow[] }>(
				`/api/screener?mode=day-imbalance&side=${side}&limit=20`
			);
			return json.results ?? [];
		},
		staleTime: 60_000,
		retry: 1
	});
}
