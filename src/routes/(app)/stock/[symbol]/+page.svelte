<script lang="ts">
	import { page } from '$app/state';
	import { createQuery } from '@tanstack/svelte-query';
	import { historyQueryOptions, candlesToCandles, candlesToVolume } from '$lib/queries/history';
	import { symbolNewsQueryOptions, secFilingsQueryOptions } from '$lib/queries/news';
	import StockChart from '$lib/charts/StockChart.svelte';
	import type { ChartMarker } from '$lib/charts/markers-overlay';
	import { tradesBySymbolQueryOptions } from '$lib/queries/trades';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import NewsList from '$lib/components/NewsList.svelte';
	import StockStats from '$lib/components/StockStats.svelte';
	import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { Tabs, TabsList, TabsTrigger, TabsContent } from '$lib/components/ui/tabs';
	import * as Select from '$lib/components/ui/select';
	import { hotkeys } from '$lib/actions/keymap';
	import '$lib/vanilla/tick-table';
	import { setTickLocale } from '$lib/vanilla/tick-table';
	import type { TickTableElement } from '$lib/vanilla/tick-table';
	import { lang, locale } from '$lib/i18n';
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
	const candleQuery = createQuery(() => ({
		...historyQueryOptions(symbol, range),
		// GATED on the load's symbol matching the CURRENT symbol: after rapid
		// /stock/A → /stock/B navigation the universal load for B may still be
		// resolving while `data` still holds A's payload — seeding B's query
		// with A's candles rendered the wrong chart under B's title (and the
		// non-empty initialData suppressed the loading skeleton).
		initialData:
			range === '1y' && data.symbol === symbol && data.initialHistory?.length
				? data.initialHistory
				: undefined,
	}));
	const candleData = $derived(candleQuery.data ? candlesToCandles(candleQuery.data) : []);
	// Volume bars for the StockChart lower pane (up/down tinted).
	const volumeData = $derived(
		candlesToVolume(candleQuery.data ?? [], 'rgba(16, 185, 129, 0.5)', 'rgba(148, 163, 184, 0.5)')
	);
	const newsQuery = createQuery(() => ({
		...symbolNewsQueryOptions(symbol)
	}));
	const filingsQuery = createQuery(() => ({
		...secFilingsQueryOptions(symbol, filingForm === 'all' ? undefined : filingForm)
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
	<StockChart
		{symbol}
		candles={candleData}
		volumes={volumeData}
		bind:range
		ranges={RANGES}
		markers={markers}
		loading={candleQuery.isPending}
	/>

	<StockStats {symbol} candles1y={range === '1y' ? (candleQuery.data ?? []) : []} />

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
