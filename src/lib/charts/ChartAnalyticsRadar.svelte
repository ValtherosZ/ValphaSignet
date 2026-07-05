<script lang="ts">
	import * as Chart from '$lib/components/ui/chart';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import type { ClosedTrade } from '$lib/db/types';
	import { bestAndWorst, divergingRadius, groupBySymbol, type SymbolStat } from '$lib/analytics/by-symbol';

	let {
		trades = [],
		loading = false,
		limit = 8
	}: {
		trades?: ClosedTrade[];
		loading?: boolean;
		limit?: number;
	} = $props();

	const chartConfig = {
		pnl: { label: 'Realized P&L', color: 'var(--chart-1)' }
	} satisfies Chart.ChartConfig;

	// Radar geometry. Breakeven sits at half the max radius; profits spike
	// outward, losses pull inward — so the polygon's shape instantly shows
	// which symbols are pulling weight.
	const GEO = { view: 320, cx: 160, cy: 160, maxRadius: 108, labelGap: 20 };
	const GRID_RINGS = [0.25, 0.5, 0.75, 1];

	const stats = $derived(groupBySymbol(trades, { limit }));
	const extremes = $derived(bestAndWorst(stats));
	const maxAbs = $derived(stats.reduce((m, s) => Math.max(m, Math.abs(s.pnl)), 0));

	function angleFor(i: number, n: number): number {
		// Start at top (-90°) and go clockwise.
		return -Math.PI / 2 + (i / n) * 2 * Math.PI;
	}

	function point(i: number, n: number, radius: number): { x: number; y: number } {
		const a = angleFor(i, n);
		return { x: GEO.cx + radius * Math.cos(a), y: GEO.cy + radius * Math.sin(a) };
	}

	const polygon = $derived.by(() => {
		const n = stats.length;
		if (n < 3) return '';
		return stats
			.map((s, i) => {
				const r = divergingRadius(s.pnl, maxAbs) * GEO.maxRadius;
				const p = point(i, n, r);
				return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
			})
			.join(' ');
	});

	const spokeCount = $derived(stats.length);

	function fmtCurrency(n: number): string {
		return `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', {
			minimumFractionDigits: 0,
			maximumFractionDigits: 0
		})}`;
	}
</script>

<Card class="py-4 sm:py-0">
	<CardHeader class="flex flex-col items-stretch border-b p-0! sm:flex-row">
		<div class="flex flex-1 flex-col justify-center gap-1 px-6 pb-3 sm:pb-0">
			<CardTitle>Per-Symbol Performance</CardTitle>
			<CardDescription>Realized P&amp;L by ticker — outward = profit, inward = loss</CardDescription>
		</div>
		<div class="flex">
			<div class="flex flex-1 flex-col justify-center gap-1 border-t border-l px-6 py-4 sm:border-t-0 sm:border-l sm:px-8 sm:py-6">
				<span class="text-xs text-muted-foreground">Best</span>
				<span class="text-lg font-bold leading-none tabular-nums text-emerald-500 sm:text-2xl">
					{extremes.best ? extremes.best.symbol : '—'}
				</span>
				<span class="text-xs tabular-nums text-emerald-500">
					{extremes.best ? fmtCurrency(extremes.best.pnl) : ''}
				</span>
			</div>
			<div class="flex flex-1 flex-col justify-center gap-1 border-t border-l px-6 py-4 sm:border-t-0 sm:border-l sm:px-8 sm:py-6">
				<span class="text-xs text-muted-foreground">Worst</span>
				<span class="text-lg font-bold leading-none tabular-nums text-red-500 sm:text-2xl">
					{extremes.worst ? extremes.worst.symbol : '—'}
				</span>
				<span class="text-xs tabular-nums text-red-500">
					{extremes.worst ? fmtCurrency(extremes.worst.pnl) : ''}
				</span>
			</div>
		</div>
	</CardHeader>
	<CardContent class="px-2 pt-4 sm:px-6 sm:pt-6">
		{#if loading}
			<Skeleton class="aspect-auto h-[320px] w-full" />
		{:else if stats.length < 3}
			<div class="flex h-[320px] items-center justify-center text-center text-sm text-muted-foreground">
				Close at least 3 distinct symbols to render the radar.
			</div>
		{:else}
			<Chart.Container config={chartConfig} class="aspect-auto h-[320px] w-full">
				<svg
					viewBox="0 0 {GEO.view} {GEO.view}"
					class="h-full w-full"
					role="img"
					aria-label="Per-symbol realized P&L radar"
				>
					<!-- Concentric grid rings -->
					{#each GRID_RINGS as frac}
						<circle
							cx={GEO.cx}
							cy={GEO.cy}
							r={frac * GEO.maxRadius}
							fill="none"
							stroke="var(--border)"
							stroke-width="1"
							opacity={frac === 0.5 ? 0.7 : 0.4}
						/>
					{/each}

					<!-- Breakeven ring label -->
					<text
						x={GEO.cx + 3}
						y={GEO.cy - 0.5 * GEO.maxRadius - 3}
						class="fill-muted-foreground text-[8px]"
					>
						breakeven
					</text>

					<!-- Axis spokes + ticker labels -->
					{#each stats as s, i (s.symbol)}
						{@const labelPt = point(i, spokeCount, GEO.maxRadius + GEO.labelGap)}
						<line
							x1={GEO.cx}
							y1={GEO.cy}
							x2={labelPt.x}
							y2={labelPt.y}
							stroke="var(--border)"
							stroke-width="1"
							opacity="0.4"
						/>
						<text
							x={labelPt.x}
							y={labelPt.y}
							text-anchor={Math.abs(labelPt.x - GEO.cx) < 5 ? 'middle' : labelPt.x > GEO.cx ? 'start' : 'end'}
							dominant-baseline="middle"
							class="fill-foreground text-[9px] font-medium"
						>
							{s.symbol}
						</text>
					{/each}

					<!-- Score polygon -->
					<polygon
						points={polygon}
						fill="var(--color-pnl)"
						fill-opacity="0.25"
						stroke="var(--color-pnl)"
						stroke-width="2"
						stroke-linejoin="round"
					/>

					<!-- Vertices: green for gain, red for loss -->
					{#each stats as s, i (s.symbol)}
						{@const r = divergingRadius(s.pnl, maxAbs) * GEO.maxRadius}
						{@const p = point(i, spokeCount, r)}
						{@const gain = s.pnl >= 0}
						<circle
							cx={p.x}
							cy={p.y}
							r="3.5"
							fill={gain ? 'var(--chart-1)' : 'var(--chart-4)'}
							stroke="var(--background)"
							stroke-width="1.5"
						/>
						<text
							x={p.x}
							y={p.y - 7}
							text-anchor="middle"
							class="text-[8px] font-medium {gain ? 'fill-emerald-500' : 'fill-red-500'}"
						>
							{fmtCurrency(s.pnl)}
						</text>
					{/each}
				</svg>
			</Chart.Container>

			<div class="mt-3 flex flex-wrap items-center gap-4">
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 rounded-[2px]" style="background: var(--chart-1)"></span>
					<span class="text-muted-foreground">Profit</span>
				</div>
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 rounded-[2px]" style="background: var(--chart-4)"></span>
					<span class="text-muted-foreground">Loss</span>
				</div>
				<span class="ml-auto text-xs text-muted-foreground tabular-nums">
					{stats.length} symbol{stats.length === 1 ? '' : 's'} · top {limit} by |P&amp;L|
				</span>
			</div>
		{/if}
	</CardContent>
</Card>
