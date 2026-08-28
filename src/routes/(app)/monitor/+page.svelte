<svelte:head>
	<title>Monitor — ValphaSignet</title>
</svelte:head>

<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { Card, CardContent, CardHeader } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import ChartImbalanceCurve from '$lib/charts/ChartImbalanceCurve.svelte';
	import { CHROME } from '$lib/charts/palette';
	import { dayImbalanceQueryOptions } from '$lib/queries/day-imbalance';

	let side = $state<'buy' | 'sell'>('buy');

	const query = createQuery(() => dayImbalanceQueryOptions(side));
	const rows = $derived(query.data ?? []);

	const scoreColor = $derived(side === 'buy' ? 'text-emerald-600' : 'text-red-500');
	const today = new Date().toLocaleDateString('en-US', {
		month: 'short',
		day: 'numeric',
		year: 'numeric'
	});

	function fmtScore(n: number): string {
		return `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}`;
	}
	function fmtPct(n: number): string {
		return `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(2)}%`;
	}
</script>

<div class="space-y-4">
	<h1 class="text-2xl font-semibold">Monitor</h1>

	<Card>
		<CardHeader class="pb-2">
			<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
				<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">
					Today's imbalance · {side === 'buy' ? 'Buy side' : 'Sell side'} · {today}
				</p>
				<div class="flex items-center gap-3">
					<span class="text-xs text-muted-foreground">change% × relative volume</span>
					<Button variant="outline" size="sm" onclick={() => (side = side === 'buy' ? 'sell' : 'buy')}>
						{side === 'buy' ? 'Show sell side' : 'Show buy side'}
					</Button>
				</div>
			</div>
		</CardHeader>
		<CardContent>
			{#if query.isPending}
				<Skeleton class="h-[260px] w-full" />
			{:else if query.isError}
				<div class="flex h-[260px] flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
					<p>Couldn't load today's imbalance.</p>
					<button type="button" class="underline" onclick={() => query.refetch()}>Retry</button>
				</div>
			{:else}
				<ChartImbalanceCurve points={rows} {side} height={260} />

				<!-- Top-5 mini ledger (landing Review-table aesthetic, hex) -->
				<div class="mt-4 space-y-1.5">
					{#each rows.slice(0, 5) as r (r.symbol)}
						<div class="flex items-center gap-2 text-xs">
							<span
								class="size-2.5 shrink-0 rounded-[2px]"
								style="background: {side === 'buy' ? CHROME.line : CHROME.negative}"
							></span>
							<span class="w-16 shrink-0 font-medium">{r.symbol}</span>
							<span class="w-20 shrink-0 text-muted-foreground tabular-nums">
								{fmtPct(r.changePercent)}
							</span>
							<span class="w-16 shrink-0 text-muted-foreground tabular-nums">
								{r.relVolume != null ? `${r.relVolume.toFixed(1)}×vol` : '—'}
							</span>
							<span class="ml-auto font-medium tabular-nums {scoreColor}">
								{fmtScore(r.score)}
							</span>
						</div>
					{/each}
				</div>
			{/if}
		</CardContent>
	</Card>
</div>
