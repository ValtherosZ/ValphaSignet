<script lang="ts">
	import { defineChart, lineY } from '@tanstack/charts';
	import { Chart } from '@tanstack/charts/svelte';
	import { tooltip } from '@tanstack/charts/tooltip';
	import { scaleLinear } from '@tanstack/charts/scales/linear';
	import { resolveCssVar } from '$lib/charts/theme-colors.svelte';
	import { scaleUtc } from 'd3-scale';
	import type { DatedValue } from '$lib/analytics/types';

	let {
		equity,
		benchmark = null,
		rangeLabel = '',
		height = 300,
		benchmarkSymbol = 'SPY'
	}: {
		equity: DatedValue[];
		benchmark?: DatedValue[] | null;
		rangeLabel?: string;
		height?: number;
		benchmarkSymbol?: string;
	} = $props();

	let containerEl = $state<HTMLDivElement | null>(null);

	// SVG mark attributes don't resolve CSS vars — resolve at the container
	// (teal = portfolio, muted = benchmark, emphasis tint = drawdown window).
	const colors = $derived.by(() => {
		void containerEl;
		return {
			portfolio: resolveCssVar('--chart-1', '#10b981', containerEl),
			benchmark: resolveCssVar('--muted-foreground', '#94a3b8', containerEl)
		};
	});

	/** Rebase a series to 100 at its first point (guards zero/short input). */
	function rebase(points: DatedValue[]): { date: Date; value: number }[] {
		if (points.length === 0 || points[0].value <= 0) return [];
		return points.map((p) => ({ date: p.date, value: (p.value / points[0].value) * 100 }));
	}

	const growth = $derived(rebase(equity));
	const growthBm = $derived(benchmark && benchmark.length >= 2 ? rebase(benchmark) : []);

	const hasData = $derived(growth.length >= 2);

	const portfolioReturn = $derived(
		hasData ? growth[growth.length - 1].value / growth[0].value - 1 : null
	);
	const benchmarkReturn = $derived(
		growthBm.length >= 2 ? growthBm[growthBm.length - 1].value / growthBm[0].value - 1 : null
	);

	// Max-drawdown window on the indexed curve: running peak index and the
	// deepest trough after it (the part of the curve a reviewer goes looking
	// for — highlighted rather than described, like the landing's Review).
	const ddWindow = $derived.by(() => {
		if (!hasData) return null;
		let peakIdx = 0;
		let worstPeakIdx = 0;
		let worstTroughIdx = 0;
		let worstDd = 0;
		for (let i = 0; i < growth.length; i++) {
			if (growth[i].value > growth[peakIdx].value) peakIdx = i;
			const dd = growth[i].value / growth[peakIdx].value - 1;
			if (dd < worstDd) {
				worstDd = dd;
				worstPeakIdx = peakIdx;
				worstTroughIdx = i;
			}
		}
		if (worstDd >= 0) return null;
		const span = growth[growth.length - 1].date.getTime() - growth[0].date.getTime();
		const at = (i: number) => (span > 0 ? ((growth[i].date.getTime() - growth[0].date.getTime()) / span) * 100 : 0);
		return {
			dd: worstDd,
			leftPct: at(worstPeakIdx),
			widthPct: Math.max(at(worstTroughIdx) - at(worstPeakIdx), 0.5),
			labelLeftPct: Math.min(at(worstTroughIdx), 88)
		};
	});

	const definition = $derived(
		defineChart({
			marks: [
				lineY(growth, {
					id: 'portfolio',
					x: 'date',
					y: 'value',
					key: (d: { date: Date; value: number }) => d.date.getTime(),
					stroke: colors.portfolio,
					strokeWidth: 1.75
				}),
				...(growthBm.length >= 2
					? [
							lineY(growthBm, {
								id: 'benchmark',
								x: 'date',
								y: 'value',
								key: (d: { date: Date; value: number }) => d.date.getTime(),
								stroke: colors.benchmark,
								strokeWidth: 1.25,
								strokeDasharray: '4 3'
							})
						]
					: [])
			],
			x: {
				scale: scaleUtc,
				nice: true,
				format: (v: number | string | Date) =>
					new Date(v).toLocaleDateString('en-US', { month: 'short' })
			},
			y: { scale: scaleLinear, grid: true },
			tooltip
		})
	);

	const pct = (n: number | null) => (n === null ? '—' : `${n >= 0 ? '+' : ''}${(n * 100).toFixed(1)}%`);
	const pctClass = (n: number | null) =>
		n === null ? 'text-muted-foreground' : n >= 0 ? 'text-emerald-600' : 'text-red-500';
</script>

<div bind:this={containerEl} class="relative w-full">
	{#if !hasData}
		<div
			class="flex items-center justify-center text-sm text-muted-foreground"
			style="height: {height}px"
		>
			Not enough history to chart growth.
		</div>
	{:else}
		<!-- Header: range label + live legend chips (landing 05 Review parity) -->
		<div class="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
			<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">
				Growth of 100{rangeLabel ? ' · ' + rangeLabel : ''}
			</p>
			<div class="flex items-center gap-5">
				<span class="flex items-center gap-2 text-xs text-muted-foreground">
					<span class="h-[2px] w-4 rounded-full bg-chart-1"></span>
					Portfolio <span class="font-medium tabular-nums text-foreground {pctClass(portfolioReturn)}">{pct(portfolioReturn)}</span>
				</span>
				{#if growthBm.length >= 2}
					<span class="flex items-center gap-2 text-xs text-muted-foreground">
						<span class="h-[2px] w-4 rounded-full bg-muted-foreground"></span>
						{benchmarkSymbol} <span class="font-medium tabular-nums text-foreground {pctClass(benchmarkReturn)}">{pct(benchmarkReturn)}</span>
					</span>
				{/if}
			</div>
		</div>

		<div class="relative" style="height: {height}px">
			<!-- Drawdown window: highlighted rather than described (landing
			     technique — positioned as a % of the date span) -->
			{#if ddWindow}
				<div
					class="pointer-events-none absolute inset-y-1 rounded-sm bg-foreground/[0.06]"
					style="left: {ddWindow.leftPct}%; width: {ddWindow.widthPct}%"
					aria-hidden="true"
				></div>
				<span
					class="pointer-events-none absolute whitespace-nowrap pl-2 text-[0.625rem] font-medium tabular-nums text-red-500"
					style="left: {ddWindow.labelLeftPct}%; top: 2%"
				>
					Max drawdown {pct(ddWindow.dd)}
				</span>
			{/if}
			<Chart {definition} {height} ariaLabel="Growth of 100 versus benchmark" />
		</div>
	{/if}
</div>
