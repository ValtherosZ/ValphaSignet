<script lang="ts">
	import { defineChart, lineY, ruleY, text } from '@tanstack/charts';
	import { Chart } from '@tanstack/charts/svelte';
	import { tooltip } from '@tanstack/charts/tooltip';
	import { scaleLinear } from '@tanstack/charts/scales/linear';
	import { scaleUtc } from 'd3-scale';
	import { CHROME } from '$lib/charts/palette';

	interface TrendPoint {
		period: string;
		score: number;
		total: number;
	}

	let {
		trend,
		height = 170,
		className = ''
	}: {
		trend: TrendPoint[];
		height?: number;
		className?: string;
	} = $props();

	// Periods are 'YYYY-MM' — parse to UTC month starts for the time scale.
	const points = $derived(
		trend
			.map((t) => ({
				date: new Date(`${t.period}-01T00:00:00Z`),
				score: t.score,
				total: t.total
			}))
			.filter((p) => !Number.isNaN(p.date.getTime()))
	);

	const hasData = $derived(points.length >= 2);

	// Y domain on the 1–5 consensus scale, padded; gridlines at 1/3/5 only
	// (landing grammar — three hairlines, tiny left numbers, nothing else).
	const yDomain = $derived.by(() => {
		if (!hasData) return { min: 1, max: 5 };
		let min = Infinity;
		let max = -Infinity;
		for (const p of points) {
			if (p.score < min) min = p.score;
			if (p.score > max) max = p.score;
		}
		return { min: Math.max(1, min - 0.25), max: Math.min(5, max + 0.25) };
	});

	const GRIDLINES = [1, 3, 5] as const;

	const gridlineLabels = $derived(
		GRIDLINES.map((v) => ({
			x: points[0]?.date ?? new Date(0),
			y: v,
			label: String(v)
		}))
	);

	const definition = $derived(
		defineChart({
			marks: [
				ruleY(
					GRIDLINES.map((v) => ({ y: v })),
					{
						id: 'gridlines',
						y: 'y',
						stroke: CHROME.hairline,
						strokeWidth: 1,
						strokeOpacity: 0.7
					}
				),
				text(gridlineLabels, {
					id: 'gridline-labels',
					x: 'x',
					y: 'y',
					text: 'label',
					fontSize: 10,
					fill: CHROME.muted,
					anchor: 'end',
					dx: -6
				}),
				lineY(points, {
					id: 'consensus',
					x: 'date',
					y: 'score',
					key: (d: { date: Date; score: number; total: number }) => d.date.getTime(),
					stroke: CHROME.line,
					strokeWidth: 1.75
				})
			],
			x: {
				scale: scaleUtc,
				nice: true,
				axis: {
					line: false,
					ticks: {
						spacing: 80,
						size: 0,
						format: (v: number | string | Date) =>
							new Date(v).toLocaleDateString('en-US', { month: 'short' })
					}
				}
			},
			y: { scale: scaleLinear, grid: false, axis: false },
			tooltip
		})
	);
</script>

<div class="w-full {className}">
	{#if !hasData}
		<div
			class="flex items-center justify-center text-sm text-muted-foreground"
			style="height: {height}px"
		>
			Not enough rating history.
		</div>
	{:else}
		<div class="relative" style="height: {height}px">
			<Chart {definition} {height} ariaLabel="Analyst consensus trend" />
		</div>
	{/if}
</div>
