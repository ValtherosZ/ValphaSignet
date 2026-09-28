<script lang="ts">
	import LightweightChart from '$lib/charts/LightweightChart.svelte';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import type { DatedValue } from '$lib/analytics/types';
	import type { ChartDataPoint } from '$lib/actions/chart';
	import { lang, locale, t } from '$lib/i18n';

	let {
		series = [],
		loading = false
	}: {
		series?: DatedValue[];
		loading?: boolean;
	} = $props();

	// "max" = worst observed drawdown this range; "current" = the latest point
	// (still-underwater or recovered). Rendered as twin stat blocks — a
	// previous Max/Current toggle only restyled the buttons (the chart never
	// changed), so the clickable affordance was decorative; plain stats now.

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
			<CardTitle>{$t('page.analytics.drawdown')}</CardTitle>
			<CardDescription>{$t('page.analytics.drawdownDesc')}</CardDescription>
		</div>
		<div class="flex">
			<div class="flex flex-1 flex-col justify-center gap-1 border-t px-6 py-4 sm:border-t-0 sm:border-l sm:px-8 sm:py-6">
				<span class="text-xs text-muted-foreground">{$t('page.analytics.drawdownMax')}</span>
				<span class="text-lg font-bold leading-none tabular-nums text-red-500 sm:text-3xl">
					{pct(maxDrawdownPct)}
				</span>
			</div>
			<div class="flex flex-1 flex-col justify-center gap-1 border-t border-l px-6 py-4 sm:border-t-0 sm:border-l sm:px-8 sm:py-6">
				<span class="text-xs text-muted-foreground">{$t('page.analytics.drawdownCurrent')}</span>
				<span
					class="text-lg font-bold leading-none tabular-nums sm:text-3xl {currentDrawdownPct < 0 ? 'text-red-500' : 'text-muted-foreground'}"
				>
					{pct(currentDrawdownPct)}
				</span>
			</div>
		</div>
	</CardHeader>
	<CardContent class="px-2 pt-4 sm:px-6 sm:pt-6">
		{#if loading}
			<Skeleton class="aspect-auto h-[180px] w-full" />
	{:else if chartData.length < 2 || allFlat}
		<div class="flex h-[180px] flex-col items-center justify-center gap-1 text-center text-sm text-muted-foreground">
			<p>{$t('page.analytics.drawdownEmpty')}</p>
			{#if allFlat && chartData.length >= 2}
				<p class="text-xs">{$t('page.analytics.drawdownFlat')}</p>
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
