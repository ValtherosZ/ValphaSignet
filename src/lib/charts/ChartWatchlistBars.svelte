<script lang="ts">
	import { BarChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import type { FundamentalData } from '$lib/db/types';

	type FundamentalsMap = Record<string, FundamentalData>;

	interface BarPoint {
		symbol: string;
		name: string;
		health: number;
		fill: string;
		status: 'healthy' | 'warning' | 'danger';
	}

	let {
		symbols = [],
		fundamentals = {},
		loading = false,
		limit = 12
	}: {
		symbols?: string[];
		fundamentals?: FundamentalsMap;
		loading?: boolean;
		limit?: number;
	} = $props();

	// chart-2/3/4 map to healthy/warning/danger via the config below, which
	// generates the matching --color-* CSS vars on Chart.Container.
	const chartConfig = {
		health: { label: 'Health', color: 'var(--chart-1)' },
		healthy: { label: 'Healthy (≥70)', color: 'var(--chart-2)' },
		warning: { label: 'Watch (40–70)', color: 'var(--chart-3)' },
		danger: { label: 'Weak (<40)', color: 'var(--chart-4)' }
	} satisfies Chart.ChartConfig;

	function bandFor(score: number): { status: BarPoint['status']; fill: string } {
		if (score >= 70) return { status: 'healthy', fill: 'var(--color-healthy)' };
		if (score >= 40) return { status: 'warning', fill: 'var(--color-warning)' };
		return { status: 'danger', fill: 'var(--color-danger)' };
	}

	// Build one bar per watchlist symbol that has a numeric health_score, sorted
	// strongest first so the healthiest stock lands at the top of the chart.
	const points = $derived.by<BarPoint[]>(() => {
		const out: BarPoint[] = [];
		for (const sym of symbols) {
			const f = fundamentals[sym];
			const score = f?.health_score;
			if (score === null || score === undefined || Number.isNaN(score)) continue;
			const { status, fill } = bandFor(score);
			out.push({ symbol: sym, name: sym, health: score, fill, status });
		}
		out.sort((a, b) => b.health - a.health);
		return out.slice(0, limit);
	});

	// `points` is sorted strongest-first; for a horizontal bar chart the first
	// datum renders at the top, so the healthiest stock lands on top — the
	// natural scan order. No reversal needed.
	const avg = $derived(points.length === 0 ? null : points.reduce((s, p) => s + p.health, 0) / points.length);
	const trackedCount = $derived(symbols.length);
	const withScoreCount = $derived(points.length);

	function fmt(n: number): string {
		return n.toFixed(0);
	}
</script>

<Card class="py-4 sm:py-0">
	<CardHeader class="flex flex-col items-stretch border-b p-0! sm:flex-row">
		<div class="flex flex-1 flex-col justify-center gap-1 px-6 pb-3 sm:pb-0">
			<CardTitle>Watchlist Health</CardTitle>
			<CardDescription>Health score (0–100) for stocks you track</CardDescription>
		</div>
		<div class="flex">
			<div class="flex flex-1 flex-col justify-center gap-1 border-t border-l px-6 py-4 sm:border-t-0 sm:border-l sm:px-8 sm:py-6">
				<span class="text-xs text-muted-foreground">Healthiest</span>
				<span class="text-lg font-bold leading-none tabular-nums text-emerald-500 sm:text-2xl">
					{points.length >= 1 ? points[0].symbol : '—'}
				</span>
				<span class="text-xs tabular-nums text-emerald-500">
					{points.length >= 1 ? fmt(points[0].health) : ''}
				</span>
			</div>
			<div class="flex flex-1 flex-col justify-center gap-1 border-t border-l px-6 py-4 sm:border-t-0 sm:border-l sm:px-8 sm:py-6">
				<span class="text-xs text-muted-foreground">Avg</span>
				<span class="text-lg font-bold leading-none tabular-nums sm:text-2xl {avg === null ? '' : avg >= 70 ? 'text-emerald-500' : avg >= 40 ? 'text-amber-500' : 'text-red-500'}">
					{avg === null ? '—' : fmt(avg)}
				</span>
				<span class="text-xs text-muted-foreground tabular-nums">{withScoreCount}/{trackedCount} scored</span>
			</div>
		</div>
	</CardHeader>
	<CardContent class="px-2 pt-4 sm:px-6 sm:pt-6">
		{#if loading}
			<Skeleton class="aspect-auto h-[280px] w-full" />
		{:else if points.length === 0}
			<div class="flex h-[280px] items-center justify-center text-center text-sm text-muted-foreground">
				{trackedCount === 0
					? 'Add stocks to your watchlist to see their health scores.'
					: 'No health scores available for your watchlist yet.'}
			</div>
		{:else}
			<Chart.Container config={chartConfig} class="aspect-auto h-[280px] w-full">
				<BarChart
					data={points}
					x="health"
					y="symbol"
					orientation="horizontal"
					xDomain={[0, 100]}
					bandPadding={0.35}
					series={[{ key: 'health', color: 'var(--chart-1)' }]}
				>
					{#snippet tooltip()}
						<Chart.Tooltip />
					{/snippet}
				</BarChart>
			</Chart.Container>

			<div class="mt-4 flex flex-wrap items-center gap-4">
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 rounded-[2px]" style="background: var(--chart-2)"></span>
					<span class="text-muted-foreground">Healthy ≥70</span>
				</div>
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 rounded-[2px]" style="background: var(--chart-3)"></span>
					<span class="text-muted-foreground">Watch 40–70</span>
				</div>
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 rounded-[2px]" style="background: var(--chart-4)"></span>
					<span class="text-muted-foreground">Weak &lt;40</span>
				</div>
			</div>
		{/if}
	</CardContent>
</Card>
