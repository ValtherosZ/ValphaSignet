<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { sectorsQueryOptions } from '$lib/queries/screener';
	import {
		Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle
	} from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { Alert, AlertDescription } from '$lib/components/ui/alert';
	import ChartSectorDonut from '$lib/charts/ChartSectorDonut.svelte';
	import AlertCircle from '@lucide/svelte/icons/alert-circle';
	import { useAuth } from '$lib/auth/clerk.svelte';

	const auth = useAuth();
	const query = createQuery(() => sectorsQueryOptions(auth.isSignedIn));

	// Same universe as before (top 6 by market cap), visualized as a donut on
	// the shared layerchart + shadcn Chart stack (matches the Analyst
	// Recommendations card). Gain/loss colors come from chart tokens.
	const topSectors = $derived(
		[...(query.data ?? [])]
			.sort((a, b) => b.totalMarketCap - a.totalMarketCap)
			.slice(0, 6)
			.map((s) => ({ sector: s.sector, avgChangePercent: s.avgChangePercent }))
			.sort((a, b) => b.avgChangePercent - a.avgChangePercent)
	);
</script>

<Card class="transition-shadow hover:shadow-md">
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
		{:else}
			<div class="mx-auto max-w-md py-2">
				<ChartSectorDonut sectors={topSectors} />
			</div>
		{/if}
	</CardContent>
	{#if !query.isPending && !query.isError && topSectors.length > 0}
		<CardFooter class="flex-col gap-2 text-sm">
			<div class="leading-none text-muted-foreground">
				Aggregated from top-150 US stocks by market cap
			</div>
		</CardFooter>
	{/if}
</Card>
