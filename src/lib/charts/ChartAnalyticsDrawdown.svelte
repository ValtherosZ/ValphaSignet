<script lang="ts">
	import { AreaChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Badge } from '$lib/components/ui/badge';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { CardAction } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import type { DatedValue } from '$lib/analytics/types';
	import { lang, locale } from '$lib/i18n';

	let {
		series = [],
		loading = false
	}: {
		series?: DatedValue[];
		loading?: boolean;
	} = $props();

	const chartConfig = {
		drawdown: { label: 'Drawdown', color: 'var(--chart-2)' }
	} satisfies Chart.ChartConfig;

	const chartData = $derived(
		series
			.filter((p) => Number.isFinite(p.value))
			.map((p) => ({ date: p.date.toISOString(), drawdown: p.value * 100 }))
	);
	const allFlat = $derived(chartData.length > 0 && chartData.every((p) => p.drawdown === chartData[0].drawdown));

	const maxDrawdownPct = $derived.by(() => {
		if (series.length === 0) return 0;
		let min = 0;
		for (const p of series) if (p.value < min) min = p.value;
		return min * 100;
	});

	function pct(n: number): string {
		return `${n.toFixed(2)}%`;
	}

	function fmtDate(value: unknown): string {
		const d = new Date(value as string | number | Date);
		return Number.isNaN(d.getTime())
			? String(value)
			: d.toLocaleDateString(locale($lang), { month: 'short', day: 'numeric', year: 'numeric' });
	}
</script>

<Card class="py-4 sm:py-0">
	<CardHeader>
		<CardTitle>Drawdown</CardTitle>
		<CardDescription>Underwater curve — peak-to-trough decline over the range</CardDescription>
			<CardAction>
			<Badge variant="outline" class="tabular-nums">
				{maxDrawdownPct < 0 ? `Max ${pct(maxDrawdownPct)}` : 'At high-water mark'}
			</Badge>
		</CardAction>
	</CardHeader>
	<CardContent>
		{#if loading}
			<Skeleton class="aspect-auto h-[180px] w-full" />
		{:else if chartData.length < 2 || allFlat}
			<!-- Ghost frame: true card height, dashed grid, zero layout jump -->
			<div
				class="flex h-[180px] flex-col items-center justify-center gap-1 rounded-md border border-dashed text-center text-sm text-muted-foreground"
				aria-hidden="true"
			>
				<p>{allFlat && chartData.length >= 2 ? 'At peak — your equity hasn\u2019t dipped below its high-water mark. Nice.' : 'No drawdown to display for this range.'}</p>
			</div>
		{:else}
			<Chart.Container config={chartConfig} class="aspect-auto h-[180px] w-full">
				<AreaChart
					data={chartData}
					x="date"
					y={['drawdown']}
					yDomain={[-100, 0]}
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
