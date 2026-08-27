<script lang="ts">
	import { defineChart, lineY } from '@tanstack/charts';
	import { Chart } from '@tanstack/charts/svelte';
	import { tooltip } from '@tanstack/charts/tooltip';
	import { scaleLinear } from '@tanstack/charts/scales/linear';
	import { scaleUtc } from 'd3-scale';
	import { resolveCssVar } from '$lib/charts/theme-colors.svelte';
	import type { LinePoint } from '$lib/queries/history';

	interface Props {
		data: LinePoint[];
		height?: number;
		color?: string;
		label?: string;
		className?: string;
	}

	let {
		data,
		height = 300,
		color = 'var(--chart-1)',
		label = 'Price',
		className = ''
	}: Props = $props();

	let containerEl = $state<HTMLDivElement | null>(null);

	// SVG presentation attributes don't resolve CSS vars — resolve to a
	// concrete color at the scoped container, same as TanStackCandlestick.
	const strokeColor = $derived.by(() => {
		void containerEl;
		const m = color.match(/^var\((--[\w-]+)\)$/);
		return m ? resolveCssVar(m[1], '#10b981', containerEl) : color;
	});

	const chartData = $derived(
		(data ?? [])
			.filter((d) => d && d.time != null && Number.isFinite(d.value))
			.map((d) => ({ time: new Date(d.time), value: d.value }))
	);

	const definition = $derived(
		defineChart({
			marks: [
				lineY(chartData, {
					id: label,
					x: 'time',
					y: 'value',
					stroke: strokeColor,
					strokeWidth: 2
				})
			],
			x: { scale: scaleUtc, nice: true },
			y: { scale: scaleLinear, grid: true },
			tooltip
		})
	);
</script>

<div bind:this={containerEl} class="aspect-auto w-full {className}" style="height: {height}px">
	{#if chartData.length > 1}
		<Chart {definition} {height} ariaLabel={label} />
	{:else}
		<div class="flex h-full items-center justify-center text-sm text-muted-foreground">
			No data available
		</div>
	{/if}
</div>
