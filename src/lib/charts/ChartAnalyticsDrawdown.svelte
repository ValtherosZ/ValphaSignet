<script lang="ts">
	import { AreaChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import type { DatedValue } from '$lib/analytics/types';
	import { lang, locale } from '$lib/i18n';

	type SeriesKey = 'max' | 'current';

	let {
		series = [],
		loading = false
	}: {
		series?: DatedValue[];
		loading?: boolean;
	} = $props();

	// "max" = worst observed drawdown this range; "current" = the latest point
	// (still-underwater or recovered). Toggling shows each prominently.
	let activeKey = $state<SeriesKey>('max');

	const chartConfig = {
		drawdown: { label: 'Drawdown', color: 'var(--chart-4)' }
	} satisfies Chart.ChartConfig;

	const chartData = $derived(
		series
			.filter((p) => Number.isFinite(p.value))
			.map((p) => ({ date: p.date, drawdown: p.value * 100 }))
	);
	const allFlat = $derived(chartData.length > 0 && chartData.every((p) => p.drawdown === chartData[0].drawdown));

	const maxDrawdownPct = $derived.by(() => {
		if (series.length === 0) return 0;
		let min = 0;
		for (const p of series) if (p.value < min) min = p.value;
		return min;
	});

	const currentDrawdownPct = $derived(series.length > 0 ? series[series.length - 1].value : 0);

	function pct(n: number): string {
		return `${(n * 100).toFixed(2)}%`;
	}

	function fmtDate(value: unknown): string {
		const d = new Date(value as string | number | Date);
		return Number.isNaN(d.getTime())
			? String(value)
			: d.toLocaleDateString(locale($lang), { month: 'short', day: 'numeric', year: 'numeric' });
	}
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
			<div class="flex h-[180px] items-center justify-center text-center text-sm text-muted-foreground">
				No drawdown to display for this range.
			</div>
		{:else}
			<Chart.Container config={chartConfig} class="aspect-auto h-[180px] w-full">
				<AreaChart
					data={chartData}
					x="date"
					series={[{ key: 'drawdown', label: 'Drawdown', color: 'var(--color-drawdown)' }]}
				>
					{#snippet tooltip()}
						<Chart.Tooltip labelFormatter={(v) => fmtDate(v)} />
					{/snippet}
				</AreaChart>
			</Chart.Container>
		{/if}
	</CardContent>
</Card>
