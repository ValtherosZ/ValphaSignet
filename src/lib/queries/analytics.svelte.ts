import { createAuthQuery } from '$lib/queries/create-auth-query';
import { createQuery } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/queries/keys';
import { usePortfolio } from '$lib/queries/portfolio.svelte';
import { useBalanceEntries } from '$lib/queries/balance-entries';
import { buildEquitySeries } from '$lib/charts/equity-series';
import {
	DEFAULT_BENCHMARK,
	buildBenchmarkSeries,
	computeBenchmarkReturn,
	fetchBenchmark
} from '$lib/analytics/benchmark';
import { computePerformance } from '$lib/analytics/metrics';
import type { DatedValue, PerformanceMetrics } from '$lib/analytics/types';

/**
 * Benchmark (SPY) price-history query. Not auth-scoped on the server (the BFF
 * reads public market data), but we still gate it on a signed-in user to avoid
 * pointlessly fetching for anonymous visitors. Pulls ~13 months of history so
 * every range incl. 1Y has data; longer histories fall back to whatever exists.
 */
function useBenchmark(symbol: string = DEFAULT_BENCHMARK, hours = 365 * 24 + 24) {
	return createQuery(() => ({
		queryKey: queryKeys.analytics.benchmark(symbol, hours),
		queryFn: () => fetchBenchmark(symbol, hours),
		staleTime: 6 * 60 * 60_000,
		retry: 1
	}));
}

/**
 * Flatten the daily equity series into total equity (deposits + realized P&L)
 * per day — the value curve the analytics metrics operate on. The underlying
 * `EquityPoint` splits contributions and P&L; analytics rolls them up.
 */
function toEquityValues(
	entries: Parameters<typeof buildEquitySeries>[0],
	trades: Parameters<typeof buildEquitySeries>[1]
): DatedValue[] {
	return buildEquitySeries(entries, trades).map((p) => ({
		date: p.date,
		value: p.deposits + p.realizedPnl
	}));
}

export interface AnalyticsState {
	/** Full (unsliced) equity value series — page slices by range. */
	equitySeries: DatedValue[];
	/** Closed trades backing the trade-stats table. */
	closedTrades: Parameters<typeof buildEquitySeries>[1];
	/** Rebased benchmark series aligned to equity dates, or null if unavailable. */
	benchmarkSeries: DatedValue[] | null;
	/** Performance over the *full* series; range-scoped recomputation lives in the page. */
	metrics: PerformanceMetrics;
	isLoading: boolean;
	error: string | null;
}

/**
 * Composes portfolio + balance entries + benchmark into the analytics surface.
 * MUST be called during a component's initialization (it calls the underlying
 * auth/context hooks). Range slicing and range-scoped metric recomputation are
 * intentionally left to the page so the chart and KPIs stay in sync via the
 * page's own `$derived`.
 */
export function useAnalytics(benchmarkSymbol: string = DEFAULT_BENCHMARK): AnalyticsState {
	const portfolio = usePortfolio();
	const entries = useBalanceEntries();
	const benchmark = useBenchmark(benchmarkSymbol);

	const closedTrades = $derived(portfolio.data?.closedTrades ?? []);
	const equitySeries = $derived(toEquityValues(entries.data ?? [], closedTrades));

	const benchmarkSeries = $derived.by<DatedValue[] | null>(() => {
		if (!benchmark.data || benchmark.data.length < 2 || equitySeries.length === 0) return null;
		const anchors = equitySeries.map((p) => p.date);
		return buildBenchmarkSeries(benchmark.data, anchors);
	});

	const benchmarkReturn = $derived(computeBenchmarkReturn(benchmarkSeries));

	const metrics = $derived(computePerformance(equitySeries, closedTrades, benchmarkReturn));

	const isLoading = $derived(portfolio.isPending || entries.isPending);
	const error = $derived(portfolio.error?.message ?? entries.error?.message ?? null);

	return {
		get equitySeries() {
			return equitySeries;
		},
		get closedTrades() {
			return closedTrades;
		},
		get benchmarkSeries() {
			return benchmarkSeries;
		},
		get metrics() {
			return metrics;
		},
		get isLoading() {
			return isLoading;
		},
		get error() {
			return error;
		}
	};
}

/** Convenience: recompute the full performance bundle for a pre-sliced series. */
export function computeScopedMetrics(
	equitySlice: DatedValue[],
	closedTrades: Parameters<typeof buildEquitySeries>[1],
	benchmarkSlice: DatedValue[] | null
): PerformanceMetrics {
	const rangeStart = equitySlice.length > 0 ? equitySlice[0].date.getTime() : 0;
	const scopedTrades = closedTrades.filter((t) => {
		const ts = new Date(t.closed_at).getTime();
		return !Number.isNaN(ts) && ts >= rangeStart;
	});
	return computePerformance(equitySlice, scopedTrades, computeBenchmarkReturn(benchmarkSlice));
}
