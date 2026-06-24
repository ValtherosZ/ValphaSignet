<script lang="ts">
	import PriceHistoryChart from '$lib/charts/PriceHistoryChart.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import {
		Table,
		TableBody,
		TableCell,
		TableHead,
		TableHeader,
		TableRow
	} from '$lib/components/ui/table';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import NewsList from '$lib/components/NewsList.svelte';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useWarmMutation } from '$lib/queries/warm';
	import { usePortfolioWithQuotes } from '$lib/queries/portfolio.svelte';
	import { createQuery } from '@tanstack/svelte-query';
	import { marketNewsQueryOptions } from '$lib/queries/news';

	const auth = useAuth();
	const warm = useWarmMutation();
	const portfolio = usePortfolioWithQuotes();
	let { data } = $props();
	const newsQuery = createQuery(() => ({
		...marketNewsQueryOptions(6),
		initialData: data.initialMarketNews,
	}));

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
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>Symbol</TableHead>
								<TableHead class="text-right">Shares</TableHead>
								<TableHead class="text-right">Price</TableHead>
								<TableHead class="text-right">Change</TableHead>
								<TableHead class="text-right">Value</TableHead>
								<TableHead class="text-right">P&amp;L</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{#each portfolio.holdings as h (h.symbol)}
								<TableRow>
									<TableCell class="font-medium">{h.symbol}</TableCell>
									<TableCell class="text-right tabular-nums">{h.shares}</TableCell>
									<TableCell class="text-right tabular-nums">{currency(h.price)}</TableCell>
									<TableCell
										class="text-right tabular-nums {h.changePercent >= 0
											? 'text-emerald-500'
											: 'text-red-500'}"
									>
										{signedPercent(h.changePercent)}
									</TableCell>
									<TableCell class="text-right tabular-nums">{currency(h.value)}</TableCell>
									<TableCell
										class="text-right tabular-nums {h.unrealizedPnl >= 0
											? 'text-emerald-500'
											: 'text-red-500'}"
									>
										{currency(h.unrealizedPnl)}
										<span class="text-xs text-muted-foreground">
							({signedPercent(h.unrealizedPnlPercent)})
						</span>
									</TableCell>
								</TableRow>
							{/each}
						</TableBody>
					</Table>
				{/if}
			</CardContent>
		</Card>
	{/if}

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
