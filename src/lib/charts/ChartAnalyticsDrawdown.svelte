<script lang="ts">
	import LightweightChart from '$lib/charts/LightweightChart.svelte';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import type { DatedValue } from '$lib/analytics/types';
	import type { ChartDataPoint } from '$lib/actions/chart';
	import { lang, locale } from '$lib/i18n';

	let {
		series = [],
		loading = false
	}: {
		series?: DatedValue[];
		loading?: boolean;
	} = $props();

	// "max" = worst observed drawdown this range; "current" = the latest point
	// (still-underwater or recovered). Toggling shows each prominently.
	let activeKey = $state<'max' | 'current'>('max');

	const chartData = $derived<ChartDataPoint[]>(
		series
			.filter((p) => Number.isFinite(p.value))
			.map((p) => ({ time: p.date.toISOString(), value: p.value * 100 }))
	);
	const allFlat = $derived(chartData.length > 0 && chartData.every((p) => p.value === chartData[0].value));

	const maxDrawdownPct = $derived.by(() => {
		if (series.length === 0) return 0;
		let min = 0;
		for (const p of series) if (p.value < min) min = p.value;
		return min * 100;
	});

	const currentDrawdownPct = $derived(series.length > 0 ? series[series.length - 1].value * 100 : 0);

	function pct(n: number): string {
		return `${n.toFixed(2)}%`;
	}

	// Pin the price axis to the full underwater band so a shallow range doesn't
	// visually exaggerate small dips.
	const RED = '#ef4444';
	const seriesOptions = {
		lineColor: RED,
		color: RED,
		topColor: 'rgba(239, 68, 68, 0.22)',
		bottomColor: 'rgba(239, 68, 68, 0)',
		priceFormat: { type: 'custom' as const, formatter: (v: number) => `${v.toFixed(2)}%`, minMove: 0.01 },
		autoscaleInfoProvider: () => ({
			priceRange: { minValue: -100, maxValue: 0 }
		})
	};
</script>

<Card class="py-4 sm:py-0">
	<CardHeader class="flex flex-col items-stretch border-b p-0! sm:flex-row">
		<div class="flex flex-1 flex-col justify-center gap-1 px-6 pb-3 sm:pb-0">
			<CardTitle>Drawdown</CardTitle>
			<CardDescription>Underwater curve — peak-to-trough decline over the range</CardDescription>
		</div>
		<div class="flex">
			<button
				type="button"
				data-active={activeKey === 'max'}
				class="flex flex-1 flex-col justify-center gap-1 border-t px-6 py-4 text-left even:border-l data-[active=true]:bg-muted/50 sm:border-t-0 sm:border-l sm:px-8 sm:py-6"
				onclick={() => (activeKey = 'max')}
			>
				<span class="text-xs text-muted-foreground">Max</span>
				<span class="text-lg font-bold leading-none tabular-nums text-red-500 sm:text-3xl">
					{pct(maxDrawdownPct)}
				</span>
			</button>
			<button
				type="button"
				data-active={activeKey === 'current'}
				class="flex flex-1 flex-col justify-center gap-1 border-t border-l px-6 py-4 text-left data-[active=true]:bg-muted/50 sm:border-t-0 sm:border-l sm:px-8 sm:py-6"
				onclick={() => (activeKey = 'current')}
			>
				<span class="text-xs text-muted-foreground">Current</span>
				<span
					class="text-lg font-bold leading-none tabular-nums sm:text-3xl {currentDrawdownPct < 0 ? 'text-red-500' : 'text-muted-foreground'}"
				>
					{pct(currentDrawdownPct)}
				</span>
			</button>
		</div>
	</CardHeader>
	<CardContent class="px-2 pt-4 sm:px-6 sm:pt-6">
		{#if loading}
			<Skeleton class="aspect-auto h-[180px] w-full" />
		{:else if chartData.length < 2 || allFlat}
			<div class="flex h-[180px] flex-col items-center justify-center gap-1 text-center text-sm text-muted-foreground">
				<p>No drawdown to display for this range.</p>
				{#if allFlat && chartData.length >= 2}
					<p class="text-xs">Your equity hasn't dipped below its high-water mark — nice.</p>
				{/if}
			</div>
		{:else}
			<LightweightChart
				type="area"
				data={chartData}
				{seriesOptions}
				height={180}
			/>
		{/if}
	</CardContent>
</Card>
