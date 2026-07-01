<script lang="ts">
	import PriceHistoryChart from '$lib/charts/PriceHistoryChart.svelte';
	import RecommendationsRadial from '$lib/charts/RecommendationsRadial.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import DataTable from '$lib/components/DataTable.svelte';
	import type { DataTableColumn } from '$lib/lit/data-table';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import NewsList from '$lib/components/NewsList.svelte';
	import SymbolSearch from '$lib/components/SymbolSearch.svelte';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useWarmMutation } from '$lib/queries/warm';
	import { usePortfolioWithQuotes, type Holding } from '$lib/queries/portfolio.svelte';
	import { createQuery, useHydrate } from '@tanstack/svelte-query';
	import { marketNewsQueryOptions } from '$lib/queries/news';

	const auth = useAuth();
	const warm = useWarmMutation();
	const portfolio = usePortfolioWithQuotes();
	let { data } = $props();
	useHydrate(data.queryClientState);
	const newsQuery = createQuery(() => marketNewsQueryOptions(6));

	let selectedSymbol = $state('AAPL');

	const message = $derived.by<string>(() => {
		if (warm.isPending) return 'Refreshing…';
		if (warm.isError) return `Refresh failed: ${warm.error?.message ?? 'unknown'}`;
		const data = warm.data;
		if (!data) return '';
		if (data.skipped) return `Skipped: ${data.reason ?? 'market closed'}`;
		if (data.ok) return `Refreshed ${data.fresh ?? 0} quotes (${data.failed ?? 0} failed, ${data.ms ?? 0}ms)`;
		return `Refresh failed: ${data.error ?? 'unknown'}`;
	});

	const currency = (n: number) =>
		n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
	const signedPercent = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;

	const holdingsColumns: DataTableColumn<Holding>[] = [
		{ key: 'symbol', header: 'Symbol', render: (h) => `<span style="font-weight:600">${h.symbol}</span>` },
		{ key: 'shares', header: 'Shares', align: 'right', render: (h) => `<span class="num">${h.shares}</span>` },
		{ key: 'price', header: 'Price', align: 'right', render: (h) => `<span class="num">${currency(h.price)}</span>` },
		{
			key: 'changePercent',
			header: 'Change',
			align: 'right',
			render: (h) => `<span class="num ${h.changePercent >= 0 ? 'pos' : 'neg'}">${signedPercent(h.changePercent)}</span>`
		},
		{ key: 'value', header: 'Value', align: 'right', render: (h) => `<span class="num">${currency(h.value)}</span>` },
		{
			key: 'unrealizedPnl',
			header: 'P&L',
			align: 'right',
			render: (h) =>
				`<span class="num ${h.unrealizedPnl >= 0 ? 'pos' : 'neg'}">${currency(h.unrealizedPnl)} <span style="font-size:0.75rem;opacity:0.7">(${signedPercent(h.unrealizedPnlPercent)})</span></span>`
		}
	];
</script>

<div class="space-y-6">
	<!-- Header -->
	<div class="flex items-center justify-between">
		<div>
			<h1 class="text-2xl font-semibold">Dashboard</h1>
			<p class="text-sm text-muted-foreground">Portfolio overview</p>
		</div>
		<Button onclick={() => warm.mutate()} disabled={warm.isPending || !auth.isSignedIn}>
			<RefreshCw class="size-4 {warm.isPending ? 'animate-spin' : ''}" />
			{warm.isPending ? 'Refreshing…' : 'Refresh data'}
		</Button>
	</div>

	{#if message}
		<p class="text-sm text-muted-foreground">{message}</p>
	{/if}

	<!-- Auth gate: ClerkProvider is loading -->
	{#if !auth.isLoaded}
		<Skeleton class="h-24 w-full" />
	{:else if !auth.isSignedIn}
		<Card>
			<CardHeader>
				<CardTitle>Sign in</CardTitle>
				<CardDescription>Sign in to view your portfolio.</CardDescription>
			</CardHeader>
		</Card>
	{:else if portfolio.error}
		<Card>
			<CardHeader>
				<CardTitle>Couldn't load portfolio</CardTitle>
				<CardDescription>{portfolio.error}</CardDescription>
			</CardHeader>
		</Card>
	{:else if portfolio.loading}
		<div class="grid gap-4 md:grid-cols-4">
			{#each Array(4) as _}
				<Skeleton class="h-24 w-full" />
			{/each}
		</div>
		<Skeleton class="h-64 w-full" />
	{:else}
		<!-- Summary cards -->
		<div class="grid gap-4 md:grid-cols-4">
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Total value</CardDescription>
					<CardTitle class="text-2xl">{currency(portfolio.totalValue)}</CardTitle>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Today's change</CardDescription>
					<CardTitle
						class="text-2xl {portfolio.totalChange >= 0 ? 'text-emerald-500' : 'text-red-500'}"
					>
						{signedPercent(portfolio.totalChangePercent)}
					</CardTitle>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Cost basis</CardDescription>
					<CardTitle class="text-2xl">{currency(portfolio.totalCost)}</CardTitle>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Cash</CardDescription>
					<CardTitle class="text-2xl">{currency(portfolio.cash)}</CardTitle>
				</CardHeader>
			</Card>
		</div>

		<!-- Holdings -->
		<Card>
			<CardHeader>
				<CardTitle>Holdings</CardTitle>
				<CardDescription>
					{portfolio.holdings.length} position{portfolio.holdings.length === 1 ? '' : 's'}
				</CardDescription>
			</CardHeader>
			<CardContent>
				{#if portfolio.holdings.length === 0}
					<p class="py-6 text-center text-sm text-muted-foreground">
						No positions yet. Add one from the Wallet page.
					</p>
				{:else}
					<DataTable
						data={portfolio.holdings}
						columns={holdingsColumns}
						gridColumns="2fr 1fr 1fr 1fr 1fr 1.4fr"
					/>
				{/if}
			</CardContent>
		</Card>
	{/if}

	<!-- Analyst recommendations (Finnhub) -->
	<Card>
		<CardHeader>
			<CardTitle>Analyst Recommendations</CardTitle>
			<CardDescription>Latest ratings from Finnhub for {selectedSymbol}</CardDescription>
		</CardHeader>
		<CardContent>
			<div class="mx-auto mb-4 max-w-sm">
				<SymbolSearch onselect={(r) => (selectedSymbol = r.symbol)} />
			</div>
			<RecommendationsRadial symbol={selectedSymbol} height={300} />
		</CardContent>
	</Card>

	<!-- Always-shown SPY chart -->
	<PriceHistoryChart
		symbol="SPY"
		range="1y"
		height={320}
		showVolume={false}
		title="SPY — S&P 500 ETF"
		description="1 Year"
	/>

	<!-- Market News -->
	<Card>
		<CardHeader>
			<CardTitle>Market News</CardTitle>
			<CardDescription>Latest headlines from Finnhub</CardDescription>
		</CardHeader>
		<CardContent>
			<NewsList items={newsQuery.data ?? []} loading={newsQuery.isPending} error={newsQuery.isError} onRetry={() => newsQuery.refetch()} />
		</CardContent>
	</Card>
</div>
