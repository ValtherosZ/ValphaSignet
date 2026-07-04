<script lang="ts">
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import HoldingsTable from '$lib/components/HoldingsTable.svelte';
	import WalletSummary from '$lib/components/WalletSummary.svelte';
	import SetBalanceForm from '$lib/components/SetBalanceForm.svelte';
	import AddPositionForm from '$lib/components/AddPositionForm.svelte';
	import ChartLineInteractive from '$lib/charts/ChartLineInteractive.svelte';
	import { usePortfolioWithQuotes } from '$lib/queries/portfolio.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';

	const auth = useAuth();
	const portfolio = usePortfolioWithQuotes();
</script>

<div class="space-y-6">
	<h1 class="text-2xl font-semibold">Wallet</h1>

	<!-- Cash + Position Value -->
	<WalletSummary />

	<!-- Account growth (contributions vs realized P&L) -->
	<ChartLineInteractive />

	<!-- Set Balance -->
	<SetBalanceForm />

	<!-- Add Position -->
	<AddPositionForm />

	<!-- Holdings -->
	<Card>
		<CardHeader>
			<CardTitle>Holdings</CardTitle>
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
					No positions yet. Add one above.
				</p>
			{:else}
				<HoldingsTable holdings={portfolio.holdings} />
			{/if}
		</CardContent>
	</Card>
</div>
