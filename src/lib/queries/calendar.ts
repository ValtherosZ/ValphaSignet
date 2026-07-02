import { queryOptions } from '@tanstack/svelte-query';
import { queryKeys } from './keys';

export interface EarningsCalendarItem {
	symbol: string;
	date: string;
	epsEstimated: number | null;
	epsActual: number | null;
	revenueEstimated: number | null;
	revenueActual: number | null;
	time: string | null;
	exchange: string | null;
}

function parseEarnings(raw: unknown[]): EarningsCalendarItem[] {
	return (raw as Record<string, unknown>[]).map((e) => ({
		symbol: String(e.symbol ?? ''),
		date: String(e.date ?? ''),
		epsEstimated: e.epsEstimated != null ? Number(e.epsEstimated) : null,
		epsActual: e.epsActual != null ? Number(e.epsActual) : null,
		revenueEstimated: e.revenueEstimated != null ? Number(e.revenueEstimated) : null,
		revenueActual: e.revenueActual != null ? Number(e.revenueActual) : null,
		time: e.time != null ? String(e.time) : null,
		exchange: e.exchange != null ? String(e.exchange) : null,
	}));
}

async function fetchEarnings(from: string, to: string): Promise<EarningsCalendarItem[]> {
	const res = await fetch(`/api/fmp/earnings-calendar?from=${from}&to=${to}`);
	if (!res.ok) throw new Error('Failed to load earnings calendar');
	const data: unknown = await res.json();
	if (!Array.isArray(data)) return [];
	return parseEarnings(data);
}

export function earningsQueryOptions(from: string, to: string) {
	return queryOptions({
		queryKey: queryKeys.calendar.earnings(from, to),
		queryFn: () => fetchEarnings(from, to),
		staleTime: 60_000,
		retry: 1,
	});
}

async function fetchMajorStocks(limit = 50): Promise<Map<string, string>> {
	const res = await fetch(`/api/screener?mode=popular&limit=${limit}`);
	if (!res.ok) return new Map();
	const json: unknown = await res.json();
	const results = (json as { results?: { symbol: string; name: string }[] })?.results ?? [];
	return new Map(results.map((r) => [r.symbol, r.name]));
}

export function majorStocksQueryOptions(limit = 50) {
	return queryOptions({
		queryKey: [...queryKeys.calendar.all, 'major-stocks', limit] as const,
		queryFn: () => fetchMajorStocks(limit),
		staleTime: 5 * 60_000,
		retry: 1,
	});
}
