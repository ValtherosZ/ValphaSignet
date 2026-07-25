<script lang="ts">
	import RecommendationsRadial from '$lib/charts/RecommendationsRadial.svelte';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import HoldingsTable from '$lib/components/HoldingsTable.svelte';
	import BarList from '$lib/components/BarList.svelte';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import ShimmerPreload from '$lib/components/ShimmerPreload.svelte';
	import NewsList from '$lib/components/NewsList.svelte';
	import SymbolSearch from '$lib/components/SymbolSearch.svelte';
	import SectorPerformance from '$lib/components/SectorPerformance.svelte';
	import BreakingNewsBanner from '$lib/components/BreakingNewsBanner.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { usePortfolioWithQuotes, type Holding } from '$lib/queries/portfolio.svelte';
	import { createQuery, useHydrate } from '@tanstack/svelte-query';
	import { marketNewsQueryOptions } from '$lib/queries/news';
	import { getQueryClient } from '$lib/queries/query-client';
	import { historyQueryOptions } from '$lib/queries/history';
	import { lang, locale } from '$lib/i18n';
	import ExportButton from '$lib/components/ExportButton.svelte';
	import { toCsv, downloadCsv, type CsvColumn } from '$lib/export/csv';
	import { untrack } from 'svelte';

	const auth = useAuth();
	const portfolio = usePortfolioWithQuotes();
	let { data } = $props();
	untrack(() => useHydrate(data.queryClientState));
	const newsQuery = createQuery(() => marketNewsQueryOptions(6));

	// Background-prefetch the largest holding's candle history so navigating
	// to that stock page is instant (data already in the TanStack cache).
	let prefetchedHistory = false;
	$effect(() => {
		if (prefetchedHistory) return;
		const top = portfolio.holdings[0];
		if (top?.symbol) {
			prefetchedHistory = true;
			getQueryClient().prefetchQuery(historyQueryOptions(top.symbol, '1y'));
		}
	});

	let selectedSymbol = $state('AAPL');
	let userPicked = $state(false);

	// Default to the user's largest holding (by position value) once the
	// portfolio loads. Stops overriding after the user manually picks a symbol.
	$effect(() => {
		if (!userPicked && portfolio.holdings.length > 0) {
			const top = [...portfolio.holdings].sort((a, b) => b.value - a.value)[0];
			selectedSymbol = top.symbol;
		}
	});

	const currency = (n: number) =>
		n.toLocaleString(locale($lang), { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
	const signedPercent = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;

	// Top-positions BarList summary (sits above the full holdings table).
	// Coloured by unrealized P&L sign so the ranking doubles as a gain/loss
	// readout; the table below retains all columns + CSV export + live prices.
	const GAIN = 'oklch(0.70 0.14 162)';
	const LOSS = 'oklch(0.66 0.17 27)';
	const topHoldings = $derived(
		[...portfolio.holdings]
			.sort((a, b) => b.value - a.value)
			.slice(0, 8)
			.map((h) => ({ name: h.symbol, value: h.value, color: h.unrealizedPnl >= 0 ? GAIN : LOSS }))
	);
	function compactCurrency(n: number): string {
		const abs = Math.abs(n);
		if (abs >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
		if (abs >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
		return `$${n.toFixed(0)}`;
	}

	function exportHoldingsCsv(): void {
		const cols: CsvColumn<Holding>[] = [
			{ header: 'Symbol', value: (h) => h.symbol },
			{ header: 'Name', value: (h) => h.name },
			{ header: 'Shares', value: (h) => h.shares },
			{ header: 'Price', value: (h) => h.price.toFixed(2) },
			{ header: 'Change %', value: (h) => `${h.changePercent.toFixed(2)}` },
			{ header: 'Value', value: (h) => h.value.toFixed(2) },
			{ header: 'Cost Basis', value: (h) => h.costBasis.toFixed(2) },
			{ header: 'Unrealized P&L', value: (h) => h.unrealizedPnl.toFixed(2) },
			{ header: 'Unrealized P&L %', value: (h) => h.unrealizedPnlPercent.toFixed(2) }
		];
		downloadCsv(`valphasignet-holdings-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(portfolio.holdings, cols));
	}
</script>

<div class="space-y-6">
	<!-- Breaking news banner (high-impact headlines only) -->
	<BreakingNewsBanner />

	<!-- Header -->
	<div class="flex items-center justify-between">
		<div>
			<h1 class="text-2xl font-semibold">Dashboard</h1>
			<p class="text-sm text-muted-foreground">Portfolio overview · prices auto-refresh</p>
		</div>
	</div>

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
		<ShimmerPreload label="Loading dashboard" cards={4} cardsClass="md:grid-cols-4" hero heroClass="h-64" />
	{:else}
		{#if portfolio.quotesError}
			<p class="text-sm text-muted-foreground">
				Live prices unavailable ({portfolio.quotesError}). Showing last-known values.
			</p>
		{/if}
		<!-- Summary cards -->
		<div class="grid gap-4 md:grid-cols-4">
		<Card>
			<CardHeader class="pb-2">
				<CardDescription>Cash + open P&amp;L</CardDescription>
				<CardTitle class="text-2xl">{currency(portfolio.totalValue)}</CardTitle>
			</CardHeader>
		</Card>
		<Card>
			<CardHeader class="pb-2">
				<CardDescription>Today's change</CardDescription>
				<CardTitle
					class="text-2xl {portfolio.quotesLoaded && portfolio.totalChange >= 0 ? 'text-emerald-500' : portfolio.quotesLoaded ? 'text-red-500' : 'text-muted-foreground'}"
				>
					{#if portfolio.quotesLoaded}
						{signedPercent(portfolio.todayChangePercent)}
					{:else}
						—
					{/if}
				</CardTitle>
				<p class="text-xs text-muted-foreground tabular-nums">
					{portfolio.quotesLoaded ? `${currency(portfolio.totalChange)} today` : 'Loading live prices…'}
				</p>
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
				<div class="flex items-center justify-between">
					<div>
						<CardTitle>Holdings</CardTitle>
						<CardDescription>
							{portfolio.holdings.length} position{portfolio.holdings.length === 1 ? '' : 's'}
						</CardDescription>
					</div>
					<ExportButton label="Export CSV" disabled={portfolio.holdings.length === 0} onclick={exportHoldingsCsv} />
				</div>
			</CardHeader>
			<CardContent>
			{#if portfolio.holdings.length === 0}
				<p class="py-6 text-center text-sm text-muted-foreground">
					No positions yet. Add one from the Wallet page.
				</p>
			{:else}
				<div class="mb-6">
					<p class="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">
						Top holdings by value
					</p>
					<BarList data={topHoldings} valueFormatter={compactCurrency} />
				</div>
				<HoldingsTable holdings={portfolio.holdings} getLivePrice={(sym) => portfolio.quotes.data?.[sym]?.price} quotesLoaded={portfolio.quotesLoaded} />
			{/if}
			</CardContent>
		</Card>
	{/if}

	<!-- Sector Performance -->
	<SectorPerformance />

	<!-- Analyst Recommendations -->
	<Card>
		<CardHeader>
			<CardTitle>Analyst Recommendations</CardTitle>
			<CardDescription>Latest ratings from Finnhub for {selectedSymbol}</CardDescription>
		</CardHeader>
		<CardContent>
			<div class="mx-auto mb-4 max-w-sm">
				<SymbolSearch onselect={(r) => { userPicked = true; selectedSymbol = r.symbol; }} />
			</div>
			<RecommendationsRadial symbol={selectedSymbol} height={300} />
		</CardContent>
	</Card>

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
