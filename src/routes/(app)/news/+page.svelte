<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { marketNewsQueryOptions, symbolNewsQueryOptions, secFilingsQueryOptions } from '$lib/queries/news';
	import NewsList from '$lib/components/NewsList.svelte';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Button } from '$lib/components/ui/button';
	import { Tabs, TabsList, TabsTrigger, TabsContent } from '$lib/components/ui/tabs';
	import Search from '@lucide/svelte/icons/search';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';

	let symbolInput = $state('');
	let activeSymbol = $state('');

	const marketNews = createQuery(() => marketNewsQueryOptions(30));
	const symbolNews = createQuery(() => ({
		...symbolNewsQueryOptions(activeSymbol),
		enabled: activeSymbol.length > 0,
	}));
	const filings = createQuery(() => ({
		...secFilingsQueryOptions(activeSymbol),
		enabled: activeSymbol.length > 0,
	}));

	function search(e: SubmitEvent) {
		e.preventDefault();
		const sym = symbolInput.trim().toUpperCase();
		if (sym) activeSymbol = sym;
	}

	function backToMarket() {
		activeSymbol = '';
		symbolInput = '';
	}
</script>

<div class="space-y-6">
	<!-- Header -->
	<div>
		<h1 class="text-2xl font-semibold">News</h1>
		<p class="text-sm text-muted-foreground">
			{activeSymbol ? `${activeSymbol} news & filings` : 'Latest market headlines'}
		</p>
	</div>

	<!-- Search bar -->
	<form class="flex gap-2" onsubmit={search}>
		<div class="relative flex-1">
			<Search class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
			<Input
				bind:value={symbolInput}
				placeholder="Search by symbol (e.g. AAPL, NVDA)…"
				class="pl-9"
			/>
		</div>
		<Button type="submit">Search</Button>
		{#if activeSymbol}
			<Button type="button" variant="outline" onclick={backToMarket}>
				<ArrowLeft class="h-4 w-4" />
				Market
			</Button>
		{/if}
	</form>

	{#if activeSymbol}
		<Tabs value="news" class="w-full">
			<TabsList>
				<TabsTrigger value="news">News</TabsTrigger>
				<TabsTrigger value="filings">SEC Filings</TabsTrigger>
			</TabsList>
			<TabsContent value="news">
				<Card>
					<CardHeader>
						<CardTitle>{activeSymbol} News</CardTitle>
						<CardDescription>Yahoo Finance &amp; FMP</CardDescription>
					</CardHeader>
					<CardContent>
						<NewsList items={symbolNews.data ?? []} loading={symbolNews.isPending} maxItems={15} />
					</CardContent>
				</Card>
			</TabsContent>
			<TabsContent value="filings">
				<Card>
					<CardHeader>
						<CardTitle>SEC Filings</CardTitle>
						<CardDescription>EDGAR regulatory filings for {activeSymbol}</CardDescription>
					</CardHeader>
					<CardContent>
						<NewsList items={filings.data ?? []} loading={filings.isPending} maxItems={10} />
					</CardContent>
				</Card>
			</TabsContent>
		</Tabs>
	{:else}
		<Card>
			<CardHeader>
				<CardTitle>Market News</CardTitle>
				<CardDescription>Latest headlines from Finnhub</CardDescription>
			</CardHeader>
			<CardContent>
				<NewsList items={marketNews.data ?? []} loading={marketNews.isPending} maxItems={30} />
			</CardContent>
		</Card>
	{/if}
</div>
