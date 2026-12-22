<script lang="ts">
	import LightweightChart, { type CrosshairPoint } from '$lib/charts/LightweightChart.svelte';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import type { DatedValue } from '$lib/analytics/types';
	import { DEFAULT_BENCHMARK } from '$lib/analytics/benchmark';
	import type { ChartDataPoint } from '$lib/actions/chart';
	import { lang, locale } from '$lib/i18n';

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
		 * The page owns this — it is the cash-flow-adjusted period return from
		 * `computeReturns` (metrics.ts), the same kind of figure as the
		 * benchmark's price return, so the two compare like for like.
		 */
		portfolioReturnPct?: number | null;
		loading?: boolean;
	} = $props();

	// Map to the chart action's wire format (daily ISO times).
	const equityData = $derived<ChartDataPoint[]>(
		equity
			.filter((p) => Number.isFinite(p.value))
			.map((p) => ({ time: p.date.toISOString(), value: p.value }))
	);
	const benchmarkData = $derived<ChartDataPoint[] | undefined>(
		benchmark && benchmark.length >= 2
			? benchmark.map((p) => ({ time: p.date.toISOString(), value: p.value }))
			: undefined
	);

	// SPY ships rebased to 100 (buildBenchmarkSeries) — period return is a
	// plain last/first ratio regardless of the base.
	const benchmarkReturnPct = $derived.by<number | null>(() => {
		if (!benchmark || benchmark.length < 2 || benchmark[0].value <= 0) return null;
		return benchmark[benchmark.length - 1].value / benchmark[0].value - 1;
	});
	const alpha = $derived(
		portfolioReturnPct !== null && benchmarkReturnPct !== null
			? portfolioReturnPct - benchmarkReturnPct
			: null
	);
	const hasBenchmark = $derived(!!benchmarkData);

	const isFlat = $derived.by(() => {
		if (equityData.length < 2) return false;
		const first = equityData[0].value;
		return equityData.every((p) => p.value === first);
	});

	// --- Crosshair readout ----------------------------------------------------
	let hover = $state<CrosshairPoint | null>(null);

	function fmtDate(unixOrIso: string): string {
		const d = new Date(Number(unixOrIso) * 1000);
		return Number.isNaN(d.getTime())
			? String(unixOrIso)
			: d.toLocaleDateString(locale($lang), { month: 'short', day: 'numeric', year: 'numeric' });
	}
	const currency = (n: number) =>
		n.toLocaleString(locale($lang), {
			style: 'currency',
			currency: 'USD',
			maximumFractionDigits: 0
		});
	const pct = (n: number | null) =>
		n === null ? '—' : `${n >= 0 ? '+' : ''}${(n * 100).toFixed(2)}%`;
	const colorFor = (n: number | null) => (n === null ? '' : n >= 0 ? 'text-emerald-600' : 'text-red-500');
</script>

<div use:motionReveal>
<Card class="py-4 sm:py-0">
	<CardHeader class="flex flex-col items-stretch border-b p-0! sm:flex-row">
		<div class="flex flex-1 flex-col justify-center gap-1 px-6 pb-3 sm:pb-0">
			<CardTitle>Portfolio vs {benchmarkSymbol}</CardTitle>
			<CardDescription>Equity (USD) with the benchmark index overlaid</CardDescription>
		</div>
		<!-- Period summary chips: each number appears exactly once on the page. -->
		<div class="flex flex-wrap items-center gap-2 px-6 pb-3 sm:justify-end sm:px-8 sm:pb-0">
			<span class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums">
				<span class="size-2 rounded-[2px] bg-chart-1"></span>
				Portfolio
				<span class={colorFor(portfolioReturnPct)}>{pct(portfolioReturnPct)}</span>
			</span>
			{#if hasBenchmark}
				<span class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums">
					<span class="size-2 rounded-[2px] bg-amber-500"></span>
					{benchmarkSymbol}
					<span class={colorFor(benchmarkReturnPct)}>{pct(benchmarkReturnPct)}</span>
				</span>
				<span class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums">
					Alpha
					<span class={colorFor(alpha)}>{pct(alpha)}</span>
				</span>
			{/if}
		</div>
	</CardHeader>
	<CardContent class="relative px-2 pt-4 sm:px-6 sm:pt-6">
		{#if loading}
			<Skeleton class="aspect-auto h-[340px] w-full" />
		{:else if equityData.length < 2 || isFlat}
			<div class="flex h-[340px] items-center justify-center text-center text-sm text-muted-foreground">
				Not enough account activity yet to chart performance.
			</div>
		{:else}
			<!-- Crosshair readout: floats top-right inside the card -->
			{#if hover}
				<div
					class="pointer-events-none absolute right-4 top-4 z-10 rounded-lg border bg-background/90 px-3 py-2 text-xs shadow-sm backdrop-blur"
				>
					<p class="font-medium text-muted-foreground">{fmtDate(hover.time)}</p>
					<p class="mt-0.5 flex items-center gap-1.5 tabular-nums">
						<span class="size-2 rounded-[2px] bg-chart-1"></span>
						<span class="font-semibold">{hover.value !== undefined ? currency(hover.value) : '—'}</span>
					</p>
					{#if hasBenchmark}
						<p class="mt-0.5 flex items-center gap-1.5 tabular-nums">
							<span class="size-2 rounded-[2px] bg-amber-500"></span>
							<span class="text-muted-foreground">{benchmarkSymbol} {hover.overlayValue !== undefined ? hover.overlayValue.toFixed(1) : '—'}</span>
						</p>
					{/if}
				</div>
			{/if}
			<LightweightChart
				type="area"
				data={equityData}
				overlay={benchmarkData}
				overlayColor="#f59e0b"
				overlayWidth={1}
				height={340}
				valuePrefix="$"
				onCrosshair={(p) => (hover = p)}
			/>
			<p class="mt-2 text-center text-[11px] text-muted-foreground">
				{benchmarkSymbol} shown on its own index scale (base 100) — compare shapes, or hover for exact values.
			</p>
		{/if}
	</CardContent>
</Card>
</div>
