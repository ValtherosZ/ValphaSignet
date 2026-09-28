import { createAuthQuery } from '$lib/queries/create-auth-query';
import { createQuery } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/queries/keys';
import { useEquityCurve, type EquityTrade } from '$lib/queries/equity';
import type { EquityPoint } from '$lib/charts/equity-series';
import {
	DEFAULT_BENCHMARK,
	buildBenchmarkSeries,
	computeBenchmarkReturn,
	fetchBenchmark
} from '$lib/analytics/benchmark';
import { computePerformance } from '$lib/analytics/metrics';
import { rangeStart } from '$lib/analytics/ranges';
import type { DatedValue, PerformanceMetrics, RangeKey } from '$lib/analytics/types';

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
 * Composes the equity digest + benchmark into the analytics surface.
 * MUST be called during a component's initialization (it calls the underlying
 * auth/context hooks). Range slicing and range-scoped metric recomputation are
 * intentionally left to the page so the chart and KPIs stay in sync via the
 * page's own `$derived`.
 */
export interface AnalyticsState {
	/** Full (unsliced) equity series — page slices by range. */
	equitySeries: EquityPoint[];
	/** Latest closed trades backing the trade-stats table (capped at 500). */
	closedTrades: EquityTrade[];
	/** True lifetime closed-trade count (may exceed closedTrades.length). */
	totalTrades: number;
	/** Rebased benchmark series aligned to equity dates, or null if unavailable. */
	benchmarkSeries: DatedValue[] | null;
	/** Performance over the *full* series; range-scoped recomputation lives in the page. */
	metrics: PerformanceMetrics;
	isLoading: boolean;
	error: string | null;
}

export function useAnalytics(benchmarkSymbol: string = DEFAULT_BENCHMARK): AnalyticsState {
	const equity = useEquityCurve();
	const benchmark = useBenchmark(benchmarkSymbol);

	const closedTrades = $derived(equity.data?.trades ?? []);
	const totalTrades = $derived(equity.data?.totalTrades ?? closedTrades.length);

	// Date revival at the consumption boundary. The client queryFn revives
	// wire dates to real Dates, but the SSR prefetch (+page.server.ts)
	// caches res.json() directly and SvelteKit re-serializes the dehydrated
	// state to the browser — so the first hydrated render feeds ISO STRINGS
	// into range slicing / benchmark anchors / chart scales, and
	// `date.getTime()` throws ("e[0].date.getTime is not a function").
	// Normalizing here covers both shapes once, for every downstream consumer.
	const equitySeries = $derived(
		(equity.data?.series ?? []).map((p) => ({
			...p,
			date: p.date instanceof Date ? p.date : new Date(p.date)
		}))
	);

	const benchmarkSeries = $derived.by<DatedValue[] | null>(() => {
		if (!benchmark.data || benchmark.data.length < 2 || equitySeries.length === 0) return null;
		const anchors = equitySeries.map((p) => p.date);
		return buildBenchmarkSeries(benchmark.data, anchors);
	});

	const benchmarkReturn = $derived(computeBenchmarkReturn(benchmarkSeries));

	const metrics = $derived(computePerformance(equitySeries, closedTrades, benchmarkReturn));

	const isLoading = $derived(equity.isPending);
	const error = $derived(equity.error?.message ?? null);

	return {
		get equitySeries() {
			return equitySeries;
		},
		get closedTrades() {
			return closedTrades;
		},
		get totalTrades() {
			return totalTrades;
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
	equitySlice: EquityPoint[],
	closedTrades: EquityTrade[],
	benchmarkSlice: DatedValue[] | null,
	rangeKey: RangeKey = 'all'
): PerformanceMetrics {
	// ANTI-BASELINE-LEAK: sliceSeries prepends the pre-cutoff point as a value
	// baseline (the day BEFORE the range starts) — filtering trades from
	// equitySlice[0]'s date counted that baseline day's fills toward Win Rate
	// / Profit Factor while their P&L was excluded from Total Return. Cut from
	// the REAL range start; 'all' keeps every trade (rangeStart → null).
	const cutoff =
		rangeStart(rangeKey) ?? (equitySlice.length > 0 ? equitySlice[0].date.getTime() : 0);
	const scopedTrades = closedTrades.filter((t) => {
		const ts = new Date(t.closed_at).getTime();
		return !Number.isNaN(ts) && ts >= cutoff;
	});
	return computePerformance(equitySlice, scopedTrades, computeBenchmarkReturn(benchmarkSlice));
}
