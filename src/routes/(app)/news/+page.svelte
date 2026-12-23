<script lang="ts">
	import { createQuery, useHydrate } from '@tanstack/svelte-query';
	import { marketNewsQueryOptions, symbolNewsQueryOptions, secFilingsQueryOptions } from '$lib/queries/news';
	import NewsList from '$lib/components/NewsList.svelte';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Button } from '$lib/components/ui/button';
	import { Tabs, TabsList, TabsTrigger, TabsContent } from '$lib/components/ui/tabs';
	import * as Select from '$lib/components/ui/select';
	import Search from '@lucide/svelte/icons/search';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import { untrack } from 'svelte';
	import { t } from '$lib/i18n';

	let { data } = $props();
	untrack(() => useHydrate(data.queryClientState));
	let symbolInput = $state('');
	let activeSymbol = $state('');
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

	// The same query the dashboard card and the breaking banner use: one fetch
	// and one poll timer for all three (a second limit meant a second provider
	// request every five minutes).
	const marketNews = createQuery(() => marketNewsQueryOptions(50));
	const symbolNews = createQuery(() => ({
		...symbolNewsQueryOptions(activeSymbol),
		enabled: activeSymbol.length > 0,
	}));
	const filings = createQuery(() => ({
		...secFilingsQueryOptions(activeSymbol, filingForm === 'all' ? undefined : filingForm),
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
<svelte:head>
	<title>{$t('page.news.title')} — ValphaSignet</title>
</svelte:head>
<div class="space-y-6">
	<!-- Header -->
	<div>
		<h1 class="text-2xl font-semibold">{$t('page.news.title')}</h1>
		<p class="text-sm text-muted-foreground">
			{activeSymbol ? $t('page.news.subtitle.symbol', { symbol: activeSymbol }) : $t('page.news.subtitle.market')}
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
						<NewsList items={symbolNews.data?.items ?? []} loading={symbolNews.isPending} maxItems={15} error={symbolNews.isError} partialFailure={symbolNews.data?.partialFailure} onRetry={() => symbolNews.refetch()} />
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
					<NewsList items={filings.data ?? []} loading={filings.isPending} maxItems={10} error={filings.isError} onRetry={() => filings.refetch()} />
				</CardContent>
				</Card>
			</TabsContent>
		</Tabs>
	{:else}
		<Card>
			<CardHeader>
				<CardTitle>Market News</CardTitle>
				<CardDescription>Latest headlines from Yahoo Finance and Finnhub</CardDescription>
			</CardHeader>
			<CardContent>
				<NewsList items={marketNews.data ?? []} loading={marketNews.isPending} maxItems={30} error={marketNews.isError} onRetry={() => marketNews.refetch()} />
			</CardContent>
		</Card>
	{/if}
</div>
