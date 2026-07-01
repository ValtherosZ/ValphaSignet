import { queryOptions } from '@tanstack/svelte-query';
import type { PriceHistory } from '$lib/db/types';

/** Fetch compact intraday sparklines for many symbols in one request. */
export async function loadSparklines(
	symbols: string[],
	hours = 24
): Promise<Record<string, PriceHistory[]>> {
	if (symbols.length === 0) return {};
	const res = await fetch(
		`/api/price-history?symbols=${encodeURIComponent(symbols.join(','))}&hours=${hours}`
	);
	if (!res.ok) return {};
	return res.json();
}

export function sparklinesQueryOptions(symbols: string[], hours = 24) {
	const sorted = [...symbols].sort();
	return queryOptions({
		queryKey: ['sparklines', hours, sorted],
		queryFn: () => loadSparklines(symbols, hours),
		enabled: sorted.length > 0,
		staleTime: 300_000, // 5 min — price_history rows are only refreshed periodically
		retry: 1,
	});
}
