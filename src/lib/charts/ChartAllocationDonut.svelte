<script lang="ts">
	import { browser } from '$app/environment';
	import { animate } from 'motion';
	import { defineChart } from '@tanstack/charts';
	import { polar, pie, radialArc } from '@tanstack/charts/polar';
	import { Chart } from '@tanstack/charts/svelte';
	import { tooltip } from '@tanstack/charts/tooltip';
	import { ALLOCATION_COLORS } from '$lib/charts/palette';

	interface AllocationSlice {
		label: string;
		weight: number;
	}

	let {
		slices,
		centerValue = '',
		centerLabel = '',
		height = 240,
		className = ''
	}: {
		slices: AllocationSlice[];
		centerValue?: string;
		centerLabel?: string;
		height?: number;
		className?: string;
	} = $props();

	// Donut parity with the previous layerchart version: inner radius 62%,
	// ~0.015 rad slices gaps, 4px rounded corners.
	const INNER_RATIO = 0.62;
	const GAP_ANGLE = 0.015;

	const slug = (s: string): string =>
		s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

	// Per-datum hex from palette.ts. @tanstack/charts resolves a string `fill`
	// option as a CONSTANT color, not a field reference — per-arc colors require
	// the function accessor (d) => d.fill below. Hex literals (not oklch/CSS-var
	// tokens) because SVG presentation attributes can't resolve var()/oklch.
	// Theme-exact --chart-1/2/3: teal-400, golden amber, teal-600.
	const sliceData = $derived(
		slices.map((s, i) => ({
			...s,
			key: slug(s.label),
			fill: ALLOCATION_COLORS[i % ALLOCATION_COLORS.length]
		}))
	);

	// Sweep-in: arcs grow from 0° on first mount via a Motion tween — the
	// pie input is the final data with values scaled by the tween progress.
	// Reduced-motion users jump straight to the full donut. Runs once;
	// later refetches swap values without re-sweeping.
	const reduce = browser && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	let sweep = $state(reduce ? 1 : 0);
	let sweepPlayed = false;
	$effect(() => {
		if (reduce || sweepPlayed || sliceData.length === 0) return;
		sweepPlayed = true;
		animate(0, 1, {
			duration: 0.9,
			ease: [0.22, 1, 0.36, 1],
			onUpdate: (v) => (sweep = v)
		});
	});

	const pieData = $derived(sliceData.map((d) => ({ ...d, weight: d.weight * sweep })));

	// pie() allocates weights into angle intervals; radialArc draws them.
	const definition = $derived(
		defineChart({
			marks: [
				polar({
					marks: [
						radialArc(pie(pieData, { value: 'weight', gapAngle: GAP_ANGLE }), {
							id: 'allocation',
							startAngle: 'startAngle',
							endAngle: 'endAngle',
							key: 'key',
							fill: (d) => d.fill,
							innerRadius: (ctx) => ctx.radius * INNER_RATIO,
							cornerRadius: 4
						})
					]
				})
			],
			tooltip
		})
	);

	const fmt = (v: number): string => `${v.toFixed(1)}%`;
</script>

<div class="w-full {className}">
	{#if sliceData.length === 0}
		<div
			class="flex items-center justify-center text-sm text-muted-foreground"
			style="min-height: {height}px"
		>
			No allocation data available.
		</div>
	{:else}
		<div class="relative" style="height: {height}px">
			<Chart {definition} {height} ariaLabel="Allocation donut" />
			<div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
				<span class="text-2xl font-semibold tabular-nums">{centerValue}</span>
				<span class="text-xs text-muted-foreground">{centerLabel}</span>
			</div>
		</div>

		<!-- Legend -->
		<div class="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
			{#each sliceData as d (d.key)}
				<div class="-mx-1 flex items-center gap-2 rounded-md px-1 text-xs transition-colors hover:bg-accent/50">
					<span class="size-2.5 shrink-0 rounded-[2px]" style="background: {d.fill}"></span>
					<span class="truncate text-muted-foreground">{d.label}</span>
					<span class="ml-auto font-medium tabular-nums">{fmt(d.weight)}</span>
				</div>
			{/each}
		</div>
	{/if}
</div>
