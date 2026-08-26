<script lang="ts">
	import { BarChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Badge } from '$lib/components/ui/badge';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { CardAction } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import type { Quote } from '$lib/queries/portfolio.svelte';

	type QuotesMap = Record<string, Quote>;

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

	const chartConfig = {
		change: { label: 'Change %', color: 'var(--chart-2)' }
	} satisfies Chart.ChartConfig;

	const barData = $derived.by<{ symbol: string; change: number }[]>(() => {
		const out: { symbol: string; change: number }[] = [];
		for (const sym of symbols) {
			const q = quotes[sym];
			if (!q || q.changePercent === undefined || q.changePercent === null || Number.isNaN(q.changePercent)) continue;
			out.push({ symbol: sym, change: q.changePercent });
		}
		out.sort((a, b) => b.change - a.change);
		return out.slice(0, limit);
	});

	const gainers = $derived(barData.filter((p) => p.change >= 0).length);
	const losers = $derived(barData.length - gainers);
	const topGainer = $derived(barData[0] ?? null);
	const avgChange = $derived(
		barData.length === 0 ? null : barData.reduce((s, p) => s + p.change, 0) / barData.length
	);

	const fmt = (v: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
</script>

<Card class="py-4 sm:py-0">
	<CardHeader>
		<CardTitle>Watchlist Movers</CardTitle>
		<CardDescription>Today's % change for stocks you track</CardDescription>
		<CardAction>
			<Badge variant="outline" class="tabular-nums">
				{topGainer ? `Top ${topGainer.symbol} +${topGainer.change.toFixed(2)}%` : `${gainers}\u25B2 / ${losers}\u25BC`}
			</Badge>
		</CardAction>
	</CardHeader>
	<CardContent>
		{#if loading}
			<Skeleton class="aspect-auto h-[280px] w-full" />
		{:else if barData.length < 2}
			<div class="flex h-[280px] flex-col items-center justify-center gap-2 rounded-md border border-dashed text-center text-sm text-muted-foreground">
				<p>
					{symbols.length === 0
						? 'Add stocks to your watchlist to see today\u2019s movers.'
						: 'No live quotes available for your watchlist yet.'}
				</p>
				<Button variant="outline" size="sm" href="/watchlist">Go to Watchlist</Button>
			</div>
		{:else}
			<Chart.Container config={chartConfig} class="aspect-auto h-[280px] w-full">
				<BarChart
					data={barData}
					x="symbol"
					y="change"
					props={{
						bars: { stroke: 'none', rounded: 'all', radius: 3 },
						xAxis: { format: (v: unknown) => String(v) },
						yAxis: { format: (v: unknown) => fmt(Number(v)) }
					}}
					series={[
						{
							key: 'change',
							label: 'Change %',
							color: 'var(--color-change)'
						}
					]}
				>
					{#snippet tooltip()}
						<Chart.Tooltip labelFormatter={(v) => String(v)}>
							{#snippet formatter({ value })}
								{fmt(Number(value))}
							{/snippet}
						</Chart.Tooltip>
					{/snippet}
				</BarChart>
			</Chart.Container>
			<div class="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted-foreground tabular-nums">
				<span>{gainers}▲ / {losers}▼</span>
				<span>Avg <span class="font-medium {avgChange !== null && avgChange >= 0 ? 'text-emerald-600' : avgChange !== null ? 'text-red-500' : ''}">{avgChange === null ? '—' : fmt(avgChange)}</span></span>
			</div>
		{/if}
	</CardContent>
</Card>
