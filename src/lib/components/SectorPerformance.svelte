<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { sectorsQueryOptions, type SectorAggregate } from '$lib/queries/screener';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { Alert, AlertDescription } from '$lib/components/ui/alert';
	import AlertCircle from '@lucide/svelte/icons/alert-circle';
	import { useAuth } from '$lib/auth/clerk.svelte';

	const auth = useAuth();
	const query = createQuery(() => sectorsQueryOptions(() => auth.getToken(), auth.isSignedIn));

	function heatClasses(pct: number): string {
		if (pct >= 2) return 'bg-emerald-500/15 border-emerald-500/40';
		if (pct >= 0.5) return 'bg-emerald-500/10 border-emerald-500/25';
		if (pct <= -2) return 'bg-red-500/15 border-red-500/40';
		if (pct <= -0.5) return 'bg-red-500/10 border-red-500/25';
		return 'bg-muted/50 border-border';
	}

	function pctColor(pct: number): string {
		return pct > 0
			? 'text-emerald-600 dark:text-emerald-400'
			: pct < 0
				? 'text-red-600 dark:text-red-400'
				: 'text-muted-foreground';
	}

	function signedPct(n: number): string {
		return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
	}

	function fmtCap(n: number): string {
		if (n >= 1e12) return `$${(n / 1e12).toFixed(1)}T`;
		if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
		if (n >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
		return `$${n.toFixed(0)}`;
	}

	const sorted = $derived(
		[...(query.data ?? [])].sort((a, b) => b.avgChangePercent - a.avgChangePercent)
	);
</script>

<Card>
	<CardHeader>
		<CardTitle>Sector Performance</CardTitle>
		<CardDescription>Daily performance &amp; P/E by market sector</CardDescription>
	</CardHeader>
	<CardContent>
		{#if query.isPending}
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
				{#each Array(11) as _}
					<Skeleton class="h-28 rounded-lg" />
				{/each}
			</div>
		{:else if query.isError}
			<Alert variant="destructive">
				<AlertCircle class="size-4" />
				<AlertDescription>
					Failed to load sector data. {query.error?.message ?? ''}
				</AlertDescription>
			</Alert>
		{:else if sorted.length === 0}
			<p class="py-6 text-center text-sm text-muted-foreground">No sector data available.</p>
		{:else}
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
				{#each sorted as s (s.sector)}
					<div
						class="flex flex-col gap-1.5 rounded-lg border p-3 transition-all hover:scale-[1.03] {heatClasses(
							s.avgChangePercent
						)}"
						title="{s.sector} — {s.stockCount} stocks, {fmtCap(s.totalMarketCap)} market cap"
					>
						<span class="truncate text-xs font-semibold">{s.sector}</span>
						<span class="text-lg font-bold tabular-nums {pctColor(s.avgChangePercent)}">
							{signedPct(s.avgChangePercent)}
						</span>
						<div class="flex items-center gap-2 text-[11px] text-muted-foreground">
							<span>P/E {s.avgPe != null ? s.avgPe.toFixed(1) : '—'}</span>
							<span>·</span>
							<span>{s.stockCount} stocks</span>
						</div>
						{#if s.topStocks.length > 0}
							<div class="flex flex-wrap gap-1">
								{#each s.topStocks.slice(0, 3) as stock (stock.symbol)}
									<span
										class="rounded bg-background/50 px-1 py-0.5 text-[10px] font-medium {pctColor(
											stock.changePercent
										)}"
									>
										{stock.symbol}
									</span>
								{/each}
							</div>
						{/if}
					</div>
				{/each}
			</div>
		{/if}
	</CardContent>
</Card>
