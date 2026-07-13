<script lang="ts">
	import { BarChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import type { Quote } from '$lib/queries/portfolio.svelte';

	type QuotesMap = Record<string, Quote>;

	interface BarPoint {
		symbol: string;
		change: number;
		fill: string;
	}

	let {
		symbols = [],
		quotes = {},
		loading = false,
		limit = 12
	}: {
		symbols?: string[];
		quotes?: QuotesMap;
		loading?: boolean;
		limit?: number;
	} = $props();

	// Daily % change per watchlist symbol, sourced from the same live quotes
	// the watchlist page already renders. This is the most reliable data path
	// (the persisted `health_score` column is never written, so a health-based
	// chart would always be empty).
	// Modern minimal diverging palette: muted emerald (gain) vs muted coral
	// (loss) — desaturated so the pair reads calm/sophisticated, diverging on
	// the green↔red axis so +/- is instantly legible. ChartStyle generates
	// --color-gain / --color-loss from these for the per-bar fills + legend.
	const chartConfig = {
		change: { label: 'Today %', color: 'var(--chart-1)' },
		gain: { label: 'Gainer', color: 'oklch(0.70 0.14 162)' },
		loss: { label: 'Loser', color: 'oklch(0.66 0.17 27)' }
	} satisfies Chart.ChartConfig;

	const points = $derived.by<BarPoint[]>(() => {
		const out: BarPoint[] = [];
		for (const sym of symbols) {
			const q = quotes[sym];
			if (!q || q.changePercent === undefined || q.changePercent === null || Number.isNaN(q.changePercent)) continue;
			const change = q.changePercent;
			out.push({ symbol: sym, change, fill: change >= 0 ? 'var(--color-gain)' : 'var(--color-loss)' });
		}
		// Biggest gainers on top, biggest losers toward the bottom.
		out.sort((a, b) => b.change - a.change);
		return out.slice(0, limit);
	});

	const trackedCount = $derived(symbols.length);
	const withQuoteCount = $derived(points.length);
	const gainers = $derived(points.filter((p) => p.change >= 0).length);
	const losers = $derived(withQuoteCount - gainers);
	const topGainer = $derived(points.length > 0 ? points[0] : null);
	const topLoser = $derived(points.length > 0 ? points[points.length - 1] : null);
	const avgChange = $derived(
		points.length === 0 ? null : points.reduce((s, p) => s + p.change, 0) / points.length
	);
	const isFlat = $derived(points.length > 0 && points.every((p) => p.change === points[0].change));

	function signed(n: number | null): string {
		return n === null ? '—' : `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
	}
</script>

<Card class="py-4 sm:py-0">
	<CardHeader class="flex flex-col items-stretch border-b p-0! sm:flex-row">
		<div class="flex flex-1 flex-col justify-center gap-1 px-6 pb-3 sm:pb-0">
			<CardTitle>Watchlist Movers</CardTitle>
			<CardDescription>Today's % change for stocks you track</CardDescription>
		</div>
		<div class="flex">
			<div class="flex flex-1 flex-col justify-center gap-1 border-t border-l px-6 py-4 sm:border-t-0 sm:border-l sm:px-8 sm:py-6">
				<span class="text-xs text-muted-foreground">Top gainer</span>
				<span class="text-lg font-bold leading-none tabular-nums text-emerald-500 sm:text-2xl">
					{topGainer ? topGainer.symbol : '—'}
				</span>
				<span class="text-xs tabular-nums text-emerald-500">{topGainer ? signed(topGainer.change) : ''}</span>
			</div>
			<div class="flex flex-1 flex-col justify-center gap-1 border-t border-l px-6 py-4 sm:border-t-0 sm:border-l sm:px-8 sm:py-6">
				<span class="text-xs text-muted-foreground">Avg</span>
				<span class="text-lg font-bold leading-none tabular-nums sm:text-2xl {avgChange === null ? '' : avgChange >= 0 ? 'text-emerald-500' : 'text-red-500'}">
					{signed(avgChange)}
				</span>
				<span class="text-xs text-muted-foreground tabular-nums">{gainers}▲ / {losers}▼</span>
			</div>
		</div>
	</CardHeader>
	<CardContent class="px-2 pt-4 sm:px-6 sm:pt-6">
		{#if loading}
			<Skeleton class="aspect-auto h-[280px] w-full" />
		{:else if points.length === 0 || isFlat}
			<div class="flex h-[280px] items-center justify-center text-center text-sm text-muted-foreground">
				{trackedCount === 0
					? 'Add stocks to your watchlist to see movers.'
					: 'No live quotes available for your watchlist yet.'}
			</div>
		{:else}
			<Chart.Container config={chartConfig} class="aspect-auto h-[280px] w-full">
				<BarChart
					data={points}
					y="symbol"
					series={[{ key: 'change' }]}
					c="fill"
					orientation="horizontal"
					bandPadding={0.35}
				>
					{#snippet tooltip()}
						<Chart.Tooltip />
					{/snippet}
				</BarChart>
			</Chart.Container>

		<div class="mt-4 flex flex-wrap items-center gap-4">
			<div class="flex items-center gap-2 text-xs">
				<span class="size-2.5 rounded-[2px]" style="background: var(--color-gain)"></span>
				<span class="text-muted-foreground">Gainer</span>
			</div>
			<div class="flex items-center gap-2 text-xs">
				<span class="size-2.5 rounded-[2px]" style="background: var(--color-loss)"></span>
				<span class="text-muted-foreground">Loser</span>
			</div>
		</div>
		{/if}
	</CardContent>
</Card>
