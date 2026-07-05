<script lang="ts">
	import { AreaChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import type { DatedValue } from '$lib/analytics/types';
	import { DEFAULT_BENCHMARK } from '$lib/analytics/benchmark';

	interface Point {
		date: Date;
		portfolio: number | null;
		benchmark: number | null;
	}

	let {
		equity = [],
		benchmark = null,
		benchmarkSymbol = DEFAULT_BENCHMARK,
		loading = false
	}: {
		equity?: DatedValue[];
		benchmark?: DatedValue[] | null;
		benchmarkSymbol?: string;
		loading?: boolean;
	} = $props();

	const chartConfig = $derived({
		portfolio: { label: 'Portfolio', color: 'var(--chart-1)' },
		benchmark: { label: benchmarkSymbol, color: 'var(--chart-2)' }
	} satisfies Chart.ChartConfig);

	// Rebase both series to 100 at the first portfolio point so the comparison
	// reads as "growth of $100" — keeps the two curves on a shared scale without
	// a dual axis. Benchmark points are already date-aligned to equity anchors.
	const merged = $derived.by<Point[]>(() => {
		if (equity.length < 2) return [];
		const base = equity[0].value;
		if (base <= 0) return equity.map((p) => ({ date: p.date, portfolio: null, benchmark: null }));
		const bmBase = benchmark && benchmark.length > 0 ? benchmark[0].value : null;
		const bmByDate = new Map<number, number>();
		if (benchmark && bmBase && bmBase > 0) {
			for (const b of benchmark) bmByDate.set(b.date.getTime(), (b.value / bmBase) * 100);
		}
		const hasBenchmark = bmByDate.size > 0;
		return equity.map((p) => ({
			date: p.date,
			portfolio: (p.value / base) * 100,
			benchmark: hasBenchmark ? (bmByDate.get(p.date.getTime()) ?? null) : null
		}));
	});

	const hasBenchmark = $derived(!!benchmark && benchmark.length >= 2);

	function fmtDate(value: unknown): string {
		const d = new Date(value as string | number | Date);
		return Number.isNaN(d.getTime())
			? String(value)
			: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	}
</script>

<Card class="pt-0">
	<CardHeader class="space-y-0 border-b py-5">
		<div class="grid flex-1 gap-1">
			<CardTitle>Portfolio vs {benchmarkSymbol}</CardTitle>
			<CardDescription>Growth of $100 — equity (deposits + realized P&amp;L) vs market benchmark</CardDescription>
		</div>
	</CardHeader>
	<CardContent class="px-2 pt-4 sm:px-6 sm:pt-6">
		{#if loading}
			<Skeleton class="aspect-auto h-[280px] w-full" />
		{:else if merged.length < 2}
			<div class="flex h-[280px] items-center justify-center text-center text-sm text-muted-foreground">
				Not enough account activity yet to chart performance.
			</div>
		{:else}
			<Chart.Container config={chartConfig} class="aspect-auto h-[280px] w-full">
				<AreaChart
					data={merged}
					x="date"
					series={[
						{ key: 'portfolio', label: 'Portfolio', color: 'var(--color-portfolio)' },
						...(hasBenchmark
							? [{ key: 'benchmark', label: benchmarkSymbol, color: 'var(--color-benchmark)' }]
							: [])
					]}
				>
					{#snippet tooltip()}
						<Chart.Tooltip labelFormatter={(v) => fmtDate(v)} />
					{/snippet}
				</AreaChart>
			</Chart.Container>

			<div class="mt-4 flex flex-wrap items-center gap-4">
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 rounded-[2px]" style="background: var(--chart-1)"></span>
					<span class="text-muted-foreground">Portfolio</span>
				</div>
				{#if hasBenchmark}
					<div class="flex items-center gap-2 text-xs">
						<span class="size-2.5 rounded-[2px]" style="background: var(--chart-2)"></span>
						<span class="text-muted-foreground">{benchmarkSymbol}</span>
					</div>
				{/if}
			</div>
		{/if}
	</CardContent>
</Card>
