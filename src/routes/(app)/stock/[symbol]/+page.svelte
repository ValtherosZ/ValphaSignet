<script lang="ts">
	import { page } from '$app/state';
	import { createQuery } from '@tanstack/svelte-query';
	import { historyQueryOptions, candlesToCandles } from '$lib/queries/history';
	import PriceHistoryChart from '$lib/charts/PriceHistoryChart.svelte';
	import LightweightChart from '$lib/charts/LightweightChart.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';

	const RANGES = ['5d', '1mo', '3mo', '6mo', '1y', '5y'] as const;

	let range = $state('1y');

	const symbol = $derived(page.params.symbol ?? '');
	const candleQuery = createQuery(() => historyQueryOptions(symbol, range));
	const candleData = $derived(candleQuery.data ? candlesToCandles(candleQuery.data) : []);
</script>

<div class="space-y-6">
	<div class="flex flex-wrap items-center justify-between gap-4">
		<div>
			<h1 class="text-2xl font-semibold">{symbol}</h1>
			<p class="text-sm text-muted-foreground">Stock Detail</p>
		</div>
		<div class="flex gap-2">
			{#each RANGES as r}
				<Button variant={range === r ? 'default' : 'outline'} size="sm" onclick={() => (range = r)}>
					{r.toUpperCase()}
				</Button>
			{/each}
		</div>
	</div>

	<PriceHistoryChart
		symbol={symbol}
		{range}
		height={300}
		title="Price History"
		description={range}
	/>

	<Card>
		<CardHeader>
			<CardTitle>Candlestick</CardTitle>
			<CardDescription>{range} OHLC price action</CardDescription>
		</CardHeader>
		<CardContent>
			{#if candleQuery.isPending}
				<Skeleton class="h-[400px] w-full" />
			{:else if !candleData.length}
				<div class="flex h-[400px] items-center justify-center text-sm text-muted-foreground">
					No data available
				</div>
			{:else}
				<LightweightChart type="candlestick" data={candleData} height={400} valuePrefix="$" />
			{/if}
		</CardContent>
	</Card>
</div>
