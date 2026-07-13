<script lang="ts">
	import { PieChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { createQuery } from '@tanstack/svelte-query';
	import { recommendationsQueryOptions, type RecommendationBuckets } from '$lib/queries/recommendations';

	interface Props {
		symbol: string;
		height?: number;
		className?: string;
	}

	let { symbol, height = 320, className = '' }: Props = $props();

	const query = createQuery(() => recommendationsQueryOptions(symbol));

	type BucketKey = 'strongBuy' | 'buy' | 'hold' | 'sell' | 'strongSell';

	const BUCKETS: { key: BucketKey; label: string; color: string }[] = [
		{ key: 'strongBuy', label: 'Strong Buy', color: 'var(--color-strongBuy)' },
		{ key: 'buy', label: 'Buy', color: 'var(--color-buy)' },
		{ key: 'hold', label: 'Hold', color: 'var(--color-hold)' },
		{ key: 'sell', label: 'Sell', color: 'var(--color-sell)' },
		{ key: 'strongSell', label: 'Strong Sell', color: 'var(--color-strongSell)' },
	];

	const chartConfig = {
		strongBuy: { label: 'Strong Buy', color: 'var(--chart-1)' },
		buy: { label: 'Buy', color: 'var(--chart-2)' },
		hold: { label: 'Hold', color: 'var(--chart-3)' },
		sell: { label: 'Sell', color: 'var(--chart-4)' },
		strongSell: { label: 'Strong Sell', color: 'var(--chart-5)' },
	} satisfies Chart.ChartConfig;

	const data = $derived(query.data);

	// Donut data for PieChart.
	const donutData = $derived(
		data
			? BUCKETS.map((b) => ({
					key: b.key,
					label: b.label,
					value: data[b.key],
					fill: b.color,
				}))
			: []
	);
</script>

<div class="w-full {className}">
	{#if query.isPending}
		<Skeleton class="w-full" style="height: {height}px" />
	{:else if query.isError}
		<div class="flex flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground" style="min-height: {height}px">
			<p>Couldn't load recommendations for {symbol}.</p>
			<button type="button" class="underline" onclick={() => query.refetch()}>Retry</button>
		</div>
	{:else if !data || data.total === 0 || donutData.every((d) => !d.value)}
		<div class="flex items-center justify-center text-center text-sm text-muted-foreground" style="min-height: {height}px">
			No analyst recommendations for {symbol}.
		</div>
	{:else}
		<div class="relative" style="height: {height}px">
			<Chart.Container config={chartConfig} class="h-full w-full">
				<PieChart
					data={donutData}
					key="key"
					label="label"
					value="value"
					c="fill"
					innerRadius={0.62}
					padAngle={0.015}
					cornerRadius={4}
				>
					{#snippet tooltip()}
						<Chart.Tooltip />
					{/snippet}
				</PieChart>
			</Chart.Container>
			<div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
				<span class="text-2xl font-semibold tabular-nums">{data.total}</span>
				<span class="text-xs text-muted-foreground">analysts</span>
				{#if data.period}
					<span class="mt-0.5 text-[10px] text-muted-foreground">{data.period}</span>
				{/if}
			</div>
		</div>

		<!-- Legend -->
		<div class="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
			{#each BUCKETS as b (b.key)}
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 shrink-0 rounded-[2px]" style="background: {b.color}"></span>
					<span class="text-muted-foreground">{b.label}</span>
					<span class="ml-auto font-medium tabular-nums">
						{data[b.key]}
						<span class="text-muted-foreground">
							({data.total ? Math.round((data[b.key] / data.total) * 100) : 0}%)
						</span>
					</span>
				</div>
			{/each}
		</div>
	{/if}
</div>
