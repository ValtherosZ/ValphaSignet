<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { sectorsQueryOptions } from '$lib/queries/screener';
	import {
		Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle
	} from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { Alert, AlertDescription } from '$lib/components/ui/alert';
	import BarList from '$lib/components/BarList.svelte';
	import AlertCircle from '@lucide/svelte/icons/alert-circle';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import { useAuth } from '$lib/auth/clerk.svelte';

	const auth = useAuth();
	const query = createQuery(() => sectorsQueryOptions(auth.isSignedIn));

	// Diverging palette kept consistent with the watchlist-movers BarList.
	const GAIN = 'oklch(0.70 0.14 162)';
	const LOSS = 'oklch(0.66 0.17 27)';

	// Same universe as the old radial (top 6 by market cap), ranked by
	// daily change — best performers on top, colour-coded gain/loss.
	const topSectors = $derived(
		[...(query.data ?? [])]
			.sort((a, b) => b.totalMarketCap - a.totalMarketCap)
			.slice(0, 6)
	);
	const positiveCount = $derived(topSectors.filter((s) => s.avgChangePercent >= 0).length);
	const barData = $derived(
		topSectors
			.map((s) => ({
				name: s.sector,
				value: s.avgChangePercent,
				color: s.avgChangePercent >= 0 ? GAIN : LOSS
			}))
			.sort((a, b) => b.value - a.value)
	);

	const fmt = (v: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
</script>

<Card>
	<CardHeader class="items-center pb-0">
		<CardTitle>Sector Performance</CardTitle>
		<CardDescription>Top 6 sectors &middot; daily change</CardDescription>
	</CardHeader>
	<CardContent class="flex-1 pb-0">
		{#if query.isPending}
			<Skeleton class="h-[240px] w-full" />
		{:else if query.isError}
			<Alert variant="destructive">
				<AlertCircle class="size-4" />
				<AlertDescription>
					Failed to load sector data. {query.error?.message ?? ''}
				</AlertDescription>
			</Alert>
		{:else if barData.length === 0}
			<p class="py-12 text-center text-sm text-muted-foreground">No sector data available.</p>
		{:else}
			<div class="mx-auto max-w-md py-2">
				<BarList data={barData} valueFormatter={fmt} />
			</div>
		{/if}
	</CardContent>
	{#if !query.isPending && !query.isError && topSectors.length > 0}
		<CardFooter class="flex-col gap-2 text-sm">
			<div class="flex items-center gap-2 font-medium leading-none">
				{positiveCount} of {topSectors.length} sectors positive this session
				<TrendingUp class="size-4" />
			</div>
			<div class="leading-none text-muted-foreground">
				Aggregated from top-150 US stocks by market cap
			</div>
		</CardFooter>
	{/if}
</Card>
