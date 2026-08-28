<script lang="ts">
	import { defineChart, lineY, ruleY, text } from '@tanstack/charts';
	import { Chart } from '@tanstack/charts/svelte';
	import { tooltip } from '@tanstack/charts/tooltip';
	import { scaleLinear } from '@tanstack/charts/scales/linear';
	import { scalePoint } from '@tanstack/charts/scales/point';
	import { CHROME } from '$lib/charts/palette';

	interface ImbalancePoint {
		symbol: string;
		score: number;
	}

	let {
		points,
		side = 'buy',
		height = 260,
		className = ''
	}: {
		points: ImbalancePoint[];
		side?: 'buy' | 'sell';
		height?: number;
		className?: string;
	} = $props();

	const hasData = $derived(points.length >= 2);
	const lineColor = $derived(side === 'buy' ? CHROME.line : CHROME.negative);

	// Y domain padded 15%; guides at 0 plus one nice line at ~80% of the max
	// magnitude (landing grammar — hairlines + tiny left numbers only).
	const yDomain = $derived.by(() => {
		if (!hasData) return { min: 0, max: 1 };
		let min = Infinity;
		let max = -Infinity;
		for (const p of points) {
			if (p.score < min) min = p.score;
			if (p.score > max) max = p.score;
		}
		const pad = Math.max(Math.abs(max), Math.abs(min)) * 0.15 || 0.1;
		return { min: min - pad, max: max + pad };
	});

	const guides = $derived.by(() => {
		if (!hasData) return [] as { y: number; label: string }[];
		const peak = Math.max(...points.map((p) => Math.abs(p.score)));
		const nice = Math.round((peak * 0.8) * 10) / 10;
		const g = [{ y: 0, label: '0' }];
		if (nice > 0) {
			g.push({ y: nice, label: String(nice) });
			g.push({ y: -nice, label: `−${nice}` });
		}
		return g;
	});

	const guideLabels = $derived(
		guides.map((g) => ({
			x: points[0]?.symbol ?? '',
			y: g.y,
			label: g.label
		}))
	);

	const definition = $derived(
		defineChart({
			marks: [
				ruleY(
					guides.map((g) => ({ y: g.y })),
					{
						id: 'guides',
						y: 'y',
						stroke: CHROME.hairline,
						strokeWidth: 1,
						strokeOpacity: 0.7
					}
				),
				text(guideLabels, {
					id: 'guide-labels',
					x: 'x',
					y: 'y',
					text: 'label',
					fontSize: 10,
					fill: CHROME.muted,
					anchor: 'end',
					dx: -6
				}),
				lineY(points, {
					id: 'imbalance',
					x: 'symbol',
					y: 'score',
					key: 'symbol',
					stroke: lineColor,
					strokeWidth: 1.75
				})
			],
			x: {
				scale: scalePoint,
				axis: {
					line: false,
					ticks: { size: 0 },
					tickLabels: { format: (v: string) => v }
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
			No imbalance data for this side yet.
		</div>
	{:else}
		<div class="relative" style="height: {height}px">
			<Chart {definition} {height} ariaLabel="Today's imbalance ranking" />
		</div>
	{/if}
</div>
