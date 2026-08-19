<script lang="ts">
	import { page } from '$app/state';
	import { createQuery } from '@tanstack/svelte-query';
	import { historyQueryOptions, candlesToCandles } from '$lib/queries/history';
	import { symbolNewsQueryOptions, secFilingsQueryOptions } from '$lib/queries/news';
	import PriceHistoryChart from '$lib/charts/PriceHistoryChart.svelte';
	import LivePriceChart from '$lib/charts/LivePriceChart.svelte';
	import LightweightChart from '$lib/charts/LightweightChart.svelte';
	import type { ChartMarker } from '$lib/charts/markers-overlay';
	import { useLiveTrades } from '$lib/live/use-live-trades.svelte';
	import { tradesBySymbolQueryOptions } from '$lib/queries/trades';
import { useAuth } from '$lib/auth/clerk.svelte';
	import NewsList from '$lib/components/NewsList.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { Tabs, TabsList, TabsTrigger, TabsContent } from '$lib/components/ui/tabs';
	import * as Select from '$lib/components/ui/select';
	import { hotkeys } from '$lib/actions/keymap';
	import '$lib/vanilla/tick-table';
	import { setTickLocale } from '$lib/vanilla/tick-table';
	import type { TickTableElement } from '$lib/vanilla/tick-table';
	import { lang, locale } from '$lib/i18n';
	import StockLogo from '$lib/components/StockLogo.svelte';
	import { isCryptoSymbol } from '$lib/config/crypto';

	$effect(() => setTickLocale(locale($lang)));

	let tickTable = $state<TickTableElement | null>(null);
	const stockHotkeys = {
		s: () => tickTable?.cycleSort()
	};

	const RANGES = ['5d', '1mo', '3mo', '6mo', '1y', '5y'] as const;

	let range = $state('1y');
	let filingForm = $state<string>('all');

	const FILING_FORMS = [
		{ value: 'all', label: 'All Forms' },
		{ value: '10-K', label: '10-K · Annual' },
		{ value: '10-Q', label: '10-Q · Quarterly' },
		{ value: '8-K', label: '8-K · Events' },
		{ value: 'S-1', label: 'S-1 · IPO' },
	];
	const filingFormLabel = $derived(
		FILING_FORMS.find((f) => f.value === filingForm)?.label ?? 'All Forms'
	);

	let { data } = $props();
	const symbol = $derived(page.params.symbol ?? '');
	const isCrypto = $derived(isCryptoSymbol(symbol));
	const auth = useAuth();
	const live = useLiveTrades(() => symbol);
	const candleQuery = createQuery(() => ({
		...historyQueryOptions(symbol, range),
		initialData: range === '1y' && data.initialHistory?.length ? data.initialHistory : undefined,
	}));
	const candleData = $derived(candleQuery.data ? candlesToCandles(candleQuery.data) : []);
	const newsQuery = createQuery(() => ({
		...symbolNewsQueryOptions(symbol),
		initialData: data.initialSymbolNews,
	}));
	const filingsQuery = createQuery(() => ({
		...secFilingsQueryOptions(symbol, filingForm === 'all' ? undefined : filingForm),
		initialData: filingForm === 'all' ? data.initialFilings : undefined,
	}));

	// Trade markers: buy (entry) from active positions, sell (exit) from closed trades.
	// Times are snapped to the daily candle grid (YYYY-MM-DD) so timeToCoordinate resolves.
	const tradesQuery = createQuery(() => tradesBySymbolQueryOptions(symbol, auth.getToken));
	const markers = $derived.by<ChartMarker[]>(() => {
		const out: ChartMarker[] = [];
		const trades = tradesQuery.data;
		if (!trades) return out;
		for (const p of trades.positions) {
			const time = p.created_at?.slice(0, 10);
			if (!time) continue;
			out.push({
				time,
				price: p.average_cost,
				direction: 'up',
				label: 'Buy',
				quantity: p.quantity
			});
		}
		for (const c of trades.closedTrades) {
			const time = c.closed_at?.slice(0, 10);
			if (!time) continue;
			out.push({
				time,
				price: c.exit_price,
				direction: 'down',
				label: 'Sell',
				quantity: c.quantity,
				entryPrice: c.entry_price,
				pnl: c.pnl,
				pnlPercent: c.pnl_percent
			});
		}
		return out;
	});
</script>

<svelte:head>
	<title>{symbol} — ValphaSignet</title>
</svelte:head>

<div use:hotkeys={stockHotkeys} class="space-y-6">
	<div class="flex flex-wrap items-center justify-between gap-4">
		<div class="flex items-center gap-3">
			<StockLogo {symbol} size="lg" />
			<div>
				<h1 class="text-2xl font-semibold">{symbol}</h1>
				<p class="text-sm text-muted-foreground">{isCrypto ? 'Crypto Detail' : 'Stock Detail'}</p>
			</div>
		</div>
		<div class="flex flex-wrap gap-2">
			{#each RANGES as r}
				<Button variant={range === r ? 'default' : 'outline'} size="sm" onclick={() => (range = r)}>
					{r.toUpperCase()}
				</Button>
			{/each}
		</div>
	</div>

	<Card>
		<CardHeader>
			<CardTitle>Live Price</CardTitle>
			<CardDescription>Real-time trades via WebSocket</CardDescription>
		</CardHeader>
		<CardContent>
			<LivePriceChart {symbol} height={180} />
		</CardContent>
	</Card>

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
			<LightweightChart type="candlestick" data={candleData} height={400} valuePrefix="$" markers={markers} getBuffer={() => live.drainCandle()} />
		{/if}
	</CardContent>
</Card>

<Card>
	<CardHeader>
		<CardTitle>Tick Data</CardTitle>
		<CardDescription>{range} OHLCV bars &middot; filter by date, click a column to sort, press S to cycle</CardDescription>
	</CardHeader>
	<CardContent>
		{#if candleQuery.isPending}
			<Skeleton class="h-[200px] w-full" />
		{:else if !candleQuery.data?.length}
			<div class="flex h-[200px] items-center justify-center text-sm text-muted-foreground">
				No data available
			</div>
		{:else}
			<vsl-tick-table bind:this={tickTable} data={candleQuery.data ?? []}></vsl-tick-table>
		{/if}
	</CardContent>
</Card>

	<Tabs value="news" class="w-full">
		<TabsList>
			<TabsTrigger value="news">News</TabsTrigger>
			{#if !isCrypto}
				<TabsTrigger value="filings">SEC Filings</TabsTrigger>
			{/if}
		</TabsList>
		<TabsContent value="news">
			<Card>
				<CardHeader>
					<CardTitle>{symbol} News</CardTitle>
					<CardDescription>Yahoo Finance &amp; FMP</CardDescription>
				</CardHeader>
				<CardContent>
					<NewsList items={newsQuery.data?.items ?? []} loading={newsQuery.isPending} maxItems={10} error={newsQuery.isError} partialFailure={newsQuery.data?.partialFailure} onRetry={() => newsQuery.refetch()} />
				</CardContent>
			</Card>
		</TabsContent>
		{#if !isCrypto}
		<TabsContent value="filings">
			<Card>
				<CardHeader>
					<CardTitle>SEC Filings</CardTitle>
					<CardDescription>EDGAR regulatory filings</CardDescription>
				</CardHeader>
				<CardContent>
					<div class="flex justify-end pb-3">
						<Select.Root type="single" bind:value={filingForm}>
							<Select.Trigger class="w-[180px]">{filingFormLabel}</Select.Trigger>
							<Select.Content>
								{#each FILING_FORMS as f}
									<Select.Item value={f.value} label={f.label}>{f.label}</Select.Item>
								{/each}
							</Select.Content>
						</Select.Root>
					</div>
					<NewsList items={filingsQuery.data ?? []} loading={filingsQuery.isPending} maxItems={10} error={filingsQuery.isError} onRetry={() => filingsQuery.refetch()} />
				</CardContent>
			</Card>
		</TabsContent>
		{/if}
	</Tabs>
</div>
