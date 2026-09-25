import { queryOptions } from '@tanstack/svelte-query';
import { queryKeys } from './keys';
import { reportDiagnostic } from '$lib/diagnostics';

export interface EconomicEvent {
	title: string;
	currency: string;
	date: string;
	impact: 'High' | 'Medium' | 'Low' | 'Holiday';
	forecast: string;
	previous: string;
	actual: string;
}

export function economicCalendarQueryOptions(
	impact?: string,
	currency?: string
) {
	const params = new URLSearchParams();
	if (impact) params.set('impact', impact);
	if (currency) params.set('currency', currency);
	const qs = params.toString();

	return queryOptions({
		queryKey: [...queryKeys.calendar.economic(), impact ?? 'all', currency ?? 'all'],
		queryFn: async () => {
			const url = `/api/economic-calendar${qs ? `?${qs}` : ''}`;
			const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
			if (!res.ok) {
				reportDiagnostic('economic-calendar-fetch-failed', `HTTP ${res.status}`);
				return [];
			}
			return (await res.json()) as EconomicEvent[];
		},
		staleTime: 5 * 60_000,
		retry: 1,
	});
}
