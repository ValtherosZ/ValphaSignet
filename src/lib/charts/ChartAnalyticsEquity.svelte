<script lang="ts">
	import { AreaChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import type { DatedValue } from '$lib/analytics/types';
	import { DEFAULT_BENCHMARK } from '$lib/analytics/benchmark';

	type SeriesKey = 'portfolio' | 'benchmark';

	let {
		equity = [],
		benchmark = null,
		benchmarkSymbol = DEFAULT_BENCHMARK,
		portfolioReturnPct = null,
		loading = false
	}: {
		equity?: DatedValue[];
		benchmark?: DatedValue[] | null;
		benchmarkSymbol?: string;
		/**
		 * Pre-computed portfolio return for the period, as a fraction (0.1 = 10%).
		 * The page owns this because Total Return must be divided by *capital
		 * deployed*, not first-day equity — see `computeReturns` in metrics.ts.
		 * When null/omitted, falls back to the (naive) first/last ratio.
		 */
		portfolioReturnPct?: number | null;
		loading?: boolean;
	} = $props();

	let activeKey = $state<SeriesKey>('portfolio');

	const chartConfig = $derived({
		portfolio: { label: 'Portfolio', color: 'var(--chart-1)' },
		benchmark: { label: benchmarkSymbol, color: 'var(--chart-2)' }
	} satisfies Chart.ChartConfig);

	const naivePortfolioReturnPct = $derived(
		equity.length >= 2 && equity[0].value > 0
			? equity[equity.length - 1].value / equity[0].value - 1
			: 0
	);

	// Prefer the page-supplied (capital-deployed) return; fall back to the
	// naive ratio only when the caller didn't pass one.
	const portfolioReturn = $derived(
		portfolioReturnPct !== null && portfolioReturnPct !== undefined
			? portfolioReturnPct
			: naivePortfolioReturnPct
	);

	const benchmarkReturnPct = $derived.by<number | null>(() => {
		if (!benchmark || benchmark.length < 2 || benchmark[0].value <= 0) return null;
		return benchmark[benchmark.length - 1].value / benchmark[0].value - 1;
	});

	const hasBenchmark = $derived(!!benchmark && benchmark.length >= 2);

	// Plot the portfolio series as RAW $ equity (deposits + realized P&L) so it
	// renders correctly even when the curve dips below zero — rebasing to a
	// "growth of $100" baseline breaks on negative values (base <= 0 → empty).
	// The benchmark stays rebased to 100 since it's only ever shown on its own
	// toggle, so the two never share an axis. The toggle-card header still
	// reports each series' period return % for direct comparison.
	const merged = $derived.by<{ date: Date; portfolio: number; benchmark: number | null }[]>(() => {
		if (equity.length < 2) return [];
		const bmByDate = new Map<number, number>();
		if (benchmark && benchmark.length > 0 && benchmark[0].value > 0) {
			const bmBase = benchmark[0].value;
			for (const b of benchmark) bmByDate.set(b.date.getTime(), (b.value / bmBase) * 100);
		}
		const has = bmByDate.size > 0;
		return equity.map((p) => ({
			date: p.date,
			portfolio: p.value,
			benchmark: has ? (bmByDate.get(p.date.getTime()) ?? null) : null
		}));
	});

	const totals = $derived({
		portfolio: portfolioReturn,
		benchmark: benchmarkReturnPct ?? 0
	});

	function signedPct(n: number): string {
		return `${n >= 0 ? '+' : ''}${(n * 100).toFixed(2)}%`;
	}

	function fmtDate(value: unknown): string {
		const d = new Date(value as string | number | Date);
		return Number.isNaN(d.getTime())
			? String(value)
			: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	}

	// If benchmark is unavailable, lock focus to portfolio so the toggle doesn't
	// surface a dead option.
	const effectiveKey = $derived<SeriesKey>(hasBenchmark ? activeKey : 'portfolio');
</script>

<Card class="py-4 sm:py-0">
	<CardHeader class="flex flex-col items-stretch border-b p-0! sm:flex-row">
		<div class="flex flex-1 flex-col justify-center gap-1 px-6 pb-3 sm:pb-0">
			<CardTitle>Portfolio vs {benchmarkSymbol}</CardTitle>
			<CardDescription>Equity ($ deposits + realized P&amp;L) vs {benchmarkSymbol} benchmark</CardDescription>
		</div>
		<div class="flex">
			<button
				type="button"
				data-active={effectiveKey === 'portfolio'}
				class="flex flex-1 flex-col justify-center gap-1 border-t px-6 py-4 text-left even:border-l data-[active=true]:bg-muted/50 sm:border-t-0 sm:border-l sm:px-8 sm:py-6"
				onclick={() => (activeKey = 'portfolio')}
			>
				<span class="text-xs text-muted-foreground">Portfolio</span>
				<span
					class="text-lg font-bold leading-none tabular-nums sm:text-3xl {portfolioReturn >= 0 ? 'text-emerald-500' : 'text-red-500'}"
				>
					{signedPct(totals.portfolio)}
				</span>
			</button>
			<button
				type="button"
				data-active={effectiveKey === 'benchmark'}
				disabled={!hasBenchmark}
				class="flex flex-1 flex-col justify-center gap-1 border-t border-l px-6 py-4 text-left data-[active=true]:bg-muted/50 sm:border-t-0 sm:border-l sm:px-8 sm:py-6 disabled:cursor-not-allowed disabled:opacity-40"
				onclick={() => (activeKey = 'benchmark')}
			>
				<span class="text-xs text-muted-foreground">{benchmarkSymbol}</span>
				<span
					class="text-lg font-bold leading-none tabular-nums sm:text-3xl {(totals.benchmark) >= 0 ? 'text-emerald-500' : 'text-red-500'}"
				>
					{benchmarkReturnPct === null ? '—' : signedPct(totals.benchmark)}
				</span>
			</button>
		</div>
	</CardHeader>
	<CardContent class="px-2 pt-4 sm:px-6 sm:pt-6">
		{#if loading}
			<Skeleton class="aspect-auto h-[280px] w-full" />
		{:else if merged.length < 2}
			<div class="flex h-[280px] items-center justify-center text-center text-sm text-muted-foreground">
				Not enough account activity yet to chart performance.
			</div>
		{:else}
			<Chart.Container config={chartConfig} class="aspect-auto h-[280px] w-full">
				<AreaChart
					data={merged}
					x="date"
					series={[
						{
							key: effectiveKey,
							label: effectiveKey === 'portfolio' ? 'Portfolio' : benchmarkSymbol,
							color: 'var(--color-' + effectiveKey + ')'
						}
					]}
				>
					{#snippet tooltip()}
						<Chart.Tooltip labelFormatter={(v) => fmtDate(v)} />
					{/snippet}
				</AreaChart>
			</Chart.Container>

			<div class="mt-4 flex flex-wrap items-center gap-4">
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 rounded-[2px]" style="background: var(--chart-1)"></span>
					<span class="text-muted-foreground">Portfolio</span>
				</div>
				{#if hasBenchmark}
					<div class="flex items-center gap-2 text-xs">
						<span class="size-2.5 rounded-[2px]" style="background: var(--chart-2)"></span>
						<span class="text-muted-foreground">{benchmarkSymbol}</span>
					</div>
				{/if}
			</div>
		{/if}
	</CardContent>
</Card>
