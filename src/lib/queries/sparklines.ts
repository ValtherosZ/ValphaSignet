import { queryOptions } from '@tanstack/svelte-query';
import type { PriceHistory } from '$lib/db/types';
import { reportDiagnostic } from '$lib/diagnostics';

/** Fetch compact intraday sparklines for many symbols in one request. */
export async function loadSparklines(
	symbols: string[],
	hours = 24
): Promise<Record<string, PriceHistory[]>> {
	if (symbols.length === 0) return {};
	const res = await fetch(
		`/api/price-history?symbols=${encodeURIComponent(symbols.join(','))}&hours=${hours}`,
		{ signal: AbortSignal.timeout(10_000) }
	);
	if (!res.ok) {
		reportDiagnostic('sparklines-fetch-failed', `HTTP ${res.status}`);
		return {};
	}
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
