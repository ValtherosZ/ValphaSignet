<script lang="ts">
	import { AreaChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import type { DatedValue } from '$lib/analytics/types';

	let {
		series = [],
		loading = false
	}: {
		series?: DatedValue[];
		loading?: boolean;
	} = $props();

	const chartConfig = {
		drawdown: { label: 'Drawdown', color: 'var(--chart-4)' }
	} satisfies Chart.ChartConfig;

	const chartData = $derived(
		series.map((p) => ({ date: p.date, drawdown: p.value * 100 }))
	);

	function fmtDate(value: unknown): string {
		const d = new Date(value as string | number | Date);
		return Number.isNaN(d.getTime())
			? String(value)
			: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	}
</script>

<Card class="pt-0">
	<CardHeader class="space-y-0 border-b py-5">
		<div class="grid flex-1 gap-1">
			<CardTitle>Drawdown</CardTitle>
			<CardDescription>Underwater curve — peak-to-trough decline (%) over the selected range</CardDescription>
		</div>
	</CardHeader>
	<CardContent class="px-2 pt-4 sm:px-6 sm:pt-6">
		{#if loading}
			<Skeleton class="aspect-auto h-[180px] w-full" />
		{:else if chartData.length < 2}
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
