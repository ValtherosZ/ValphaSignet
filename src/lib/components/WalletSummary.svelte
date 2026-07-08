<script lang="ts">
	import { usePortfolioWithQuotes } from '$lib/queries/portfolio.svelte';
	import { Card, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { lang, locale } from '$lib/i18n';

	const auth = useAuth();
	const portfolio = usePortfolioWithQuotes();

	const currency = (n: number) =>
		n.toLocaleString(locale($lang), { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
</script>

{#if !auth.isSignedIn}
	<Skeleton class="h-24 w-full" />
{:else if portfolio.loading}
	<div class="grid gap-4 md:grid-cols-2">
		<Skeleton class="h-24 w-full" />
		<Skeleton class="h-24 w-full" />
	</div>
{:else}
	<div class="grid gap-4 md:grid-cols-2">
		<Card>
			<CardHeader class="pb-2">
				<CardDescription>Available Cash</CardDescription>
				<CardTitle class="text-2xl">{currency(portfolio.cash)}</CardTitle>
			</CardHeader>
		</Card>
		<Card>
			<CardHeader class="pb-2">
				<CardDescription>Position Value</CardDescription>
				<CardTitle
					class="text-2xl {portfolio.totalChange >= 0 ? 'text-emerald-500' : 'text-red-500'}"
				>
					{currency(portfolio.holdingsValue)}
				</CardTitle>
			</CardHeader>
		</Card>
	</div>
{/if}
