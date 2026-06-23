<script lang="ts">
	import { page } from '$app/state';
	import { createQuery } from '@tanstack/svelte-query';
	import { historyQueryOptions, candlesToCandles } from '$lib/queries/history';
	import { symbolNewsQueryOptions, secFilingsQueryOptions } from '$lib/queries/news';
	import PriceHistoryChart from '$lib/charts/PriceHistoryChart.svelte';
	import LightweightChart from '$lib/charts/LightweightChart.svelte';
	import NewsList from '$lib/components/NewsList.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { Tabs, TabsList, TabsTrigger, TabsContent } from '$lib/components/ui/tabs';

	const RANGES = ['5d', '1mo', '3mo', '6mo', '1y', '5y'] as const;

	let range = $state('1y');

	const symbol = $derived(page.params.symbol ?? '');
	const candleQuery = createQuery(() => historyQueryOptions(symbol, range));
	const candleData = $derived(candleQuery.data ? candlesToCandles(candleQuery.data) : []);
	const newsQuery = createQuery(() => symbolNewsQueryOptions(symbol));
	const filingsQuery = createQuery(() => secFilingsQueryOptions(symbol));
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

	<Tabs value="news" class="w-full">
		<TabsList>
			<TabsTrigger value="news">News</TabsTrigger>
			<TabsTrigger value="filings">SEC Filings</TabsTrigger>
		</TabsList>
		<TabsContent value="news">
			<Card>
				<CardHeader>
					<CardTitle>{symbol} News</CardTitle>
					<CardDescription>Yahoo Finance &amp; FMP</CardDescription>
				</CardHeader>
				<CardContent>
					<NewsList items={newsQuery.data ?? []} loading={newsQuery.isPending} maxItems={10} />
				</CardContent>
			</Card>
		</TabsContent>
		<TabsContent value="filings">
			<Card>
				<CardHeader>
					<CardTitle>SEC Filings</CardTitle>
					<CardDescription>EDGAR regulatory filings</CardDescription>
				</CardHeader>
				<CardContent>
					<NewsList items={filingsQuery.data ?? []} loading={filingsQuery.isPending} maxItems={10} />
				</CardContent>
			</Card>
		</TabsContent>
	</Tabs>
</div>
