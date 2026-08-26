<script lang="ts">
	import { useHydrate } from '@tanstack/svelte-query';
	import { untrack } from 'svelte';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import HoldingsTable from '$lib/components/HoldingsTable.svelte';
	import WalletSummary from '$lib/components/WalletSummary.svelte';
	import SetBalanceForm from '$lib/components/SetBalanceForm.svelte';
	import ChartLineInteractive from '$lib/charts/ChartLineInteractive.svelte';
	import { usePortfolioWithQuotes } from '$lib/queries/portfolio.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { t } from '$lib/i18n';

	let { data } = $props();
	untrack(() => useHydrate(data.queryClientState));

	const auth = useAuth();
	const portfolio = usePortfolioWithQuotes();
</script>
<svelte:head>
	<title>{$t('page.wallet.title')} — ValphaSignet</title>
</svelte:head>
<div class="space-y-6">
	<h1 class="text-2xl font-semibold">{$t('page.wallet.title')}</h1>

	<!-- Cash + Position Value -->
	<WalletSummary />

	<!-- Account growth (contributions vs realized P&L) -->
	<ChartLineInteractive />

	<!-- Set Balance -->
	<SetBalanceForm />

	<!-- Holdings -->
	<Card>
		<CardHeader>
			<CardTitle>{$t('page.wallet.holdings')}</CardTitle>
			<CardDescription>
				{portfolio.holdings.length} position{portfolio.holdings.length === 1 ? '' : 's'}
			</CardDescription>
		</CardHeader>
		<CardContent>
			{#if !auth.isSignedIn}
				<p class="py-6 text-center text-sm text-muted-foreground">Sign in to view your holdings.</p>
			{:else if portfolio.portfolioLoading}
				<Skeleton class="h-48 w-full" />
			{:else if portfolio.holdings.length === 0}
				<p class="py-6 text-center text-sm text-muted-foreground">
					{$t('page.wallet.holdings.empty')}
				</p>
			{:else}
				<HoldingsTable holdings={portfolio.holdings} getLivePrice={(sym) => portfolio.quotes.data?.[sym]?.price} />
			{/if}
		</CardContent>
	</Card>
</div>
