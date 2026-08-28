<script lang="ts">
	import { defineChart } from '@tanstack/charts';
	import { polar, pie, radialArc } from '@tanstack/charts/polar';
	import { Chart } from '@tanstack/charts/svelte';
	import { tooltip } from '@tanstack/charts/tooltip';
	import { resolveCssVar } from '$lib/charts/theme-colors.svelte';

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

	let containerEl = $state<HTMLDivElement | null>(null);

	// Donut parity with the previous layerchart version: inner radius 62%,
	// ~0.015 rad slices gaps, 4px rounded corners, chart-N palette by position.
	const INNER_RATIO = 0.62;
	const GAP_ANGLE = 0.015;

	// Fallbacks mirror the --chart-N tokens in globals.css (oklch).
	const CHART_FALLBACKS = [
		'oklch(0.69 0.12 184)',
		'oklch(0.80 0.16 75)',
		'oklch(0.6 0.1 184)',
		'oklch(0.78 0.15 70)',
		'oklch(0.62 0.22 25)'
	];

	const slug = (s: string): string =>
		s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

	// SVG fill ATTRIBUTES can't resolve CSS var() — resolve the chart-N
	// palette to concrete colors at the scoped container (same approach as
	// RecommendationsRadial); raw var() strings render black.
	const sliceData = $derived.by(() => {
		void containerEl;
		return slices.map((s, i) => {
			const n = (i % 5) + 1;
			return {
				...s,
				key: slug(s.label),
				fill: resolveCssVar(`--chart-${n}`, CHART_FALLBACKS[n - 1], containerEl)
			};
		});
	});

	// pie() allocates weights into angle intervals; radialArc draws them.
	const definition = $derived(
		defineChart({
			marks: [
				polar({
					marks: [
						radialArc(pie(sliceData, { value: 'weight', gapAngle: GAP_ANGLE }), {
							id: 'allocation',
							startAngle: 'startAngle',
							endAngle: 'endAngle',
							key: 'key',
							fill: 'fill',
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

<div bind:this={containerEl} class="w-full {className}">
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
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 shrink-0 rounded-[2px]" style="background: {d.fill}"></span>
					<span class="truncate text-muted-foreground">{d.label}</span>
					<span class="ml-auto font-medium tabular-nums">{fmt(d.weight)}</span>
				</div>
			{/each}
		</div>
	{/if}
</div>
