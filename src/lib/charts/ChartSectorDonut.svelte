<script lang="ts">
	import { browser } from '$app/environment';
	import { animate } from 'motion';
	import { defineChart } from '@tanstack/charts';
	import { polar, pie, radialArc } from '@tanstack/charts/polar';
	import { Chart } from '@tanstack/charts/svelte';
	import { tooltip } from '@tanstack/charts/tooltip';
	import { SECTOR_GAIN, SECTOR_LOSS } from '$lib/charts/palette';

	interface SectorDatum {
		sector: string;
		avgChangePercent: number;
	}

	let {
		sectors,
		height = 240,
		className = ''
	}: {
		sectors: SectorDatum[];
		height?: number;
		className?: string;
	} = $props();

	// Literal hex (palette.ts) — mirrors the theme's RGB --lc-up/--lc-down
	// tokens exactly, same teal/red as the candlesticks. A string `fill` option
	// is a CONSTANT in @tanstack/charts, so per-arc colors use the function
	// accessor (d) => d.fill; hex literals avoid SVG attributes' var()/oklch
	// limits.
	const GAIN = SECTOR_GAIN;
	const LOSS = SECTOR_LOSS;

	const slug = (s: string): string =>
		s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

	// Arc size = |change| so a -3% sector doesn't dwarf a +3% one by magnitude
	// alone; the color carries the sign, the tooltip/legend carry the value.
	// Donut parity: inner radius 62%, ~0.015 rad gaps, 4px rounded corners.
	const INNER_RATIO = 0.62;
	const GAP_ANGLE = 0.015;

	const donutData = $derived(
		sectors.map((s) => ({
			key: slug(s.sector),
			label: s.sector,
			value: Math.abs(s.avgChangePercent),
			signed: s.avgChangePercent,
			fill: s.avgChangePercent >= 0 ? GAIN : LOSS
		}))
	);

	// Sweep-in (see ChartAllocationDonut): arcs grow from 0° on first mount.
	const reduce = browser && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	let sweep = $state(reduce ? 1 : 0);
	let sweepPlayed = false;
	$effect(() => {
		if (reduce || sweepPlayed || donutData.length === 0) return;
		sweepPlayed = true;
		animate(0, 1, {
			duration: 0.9,
			ease: [0.22, 1, 0.36, 1],
			onUpdate: (v) => (sweep = v)
		});
	});

	const pieData = $derived(donutData.map((d) => ({ ...d, value: d.value * sweep })));

	const definition = $derived(
		defineChart({
			marks: [
				polar({
					marks: [
						radialArc(pie(pieData, { value: 'value', gapAngle: GAP_ANGLE }), {
							id: 'sectors',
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

	const positiveCount = $derived(sectors.filter((s) => s.avgChangePercent >= 0).length);

	const fmt = (v: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
</script>

<div class="w-full {className}">
	{#if donutData.length === 0}
		<div
			class="flex items-center justify-center text-sm text-muted-foreground"
			style="min-height: {height}px"
		>
			No sector data available.
		</div>
	{:else}
		<div class="relative" style="height: {height}px">
			<Chart {definition} {height} ariaLabel="Sector performance donut" />
			<div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
				<span class="text-2xl font-semibold tabular-nums">{positiveCount}/{sectors.length}</span>
				<span class="text-xs text-muted-foreground">sectors ▲</span>
			</div>
		</div>

		<!-- Legend -->
		<div class="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5">
			{#each donutData as d (d.key)}
				<div class="-mx-1 flex items-center gap-2 rounded-md px-1 text-xs transition-colors hover:bg-accent/50">
					<span class="size-2.5 shrink-0 rounded-[2px]" style="background: {d.fill}"></span>
					<span class="truncate text-muted-foreground">{d.label}</span>
					<span class="ml-auto font-medium tabular-nums {d.signed >= 0 ? 'text-chart-1' : 'text-chart-5'}">
						{fmt(d.signed)}
					</span>
				</div>
			{/each}
		</div>
	{/if}
</div>
