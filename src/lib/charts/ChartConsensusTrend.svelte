<script lang="ts">
	import { defineChart, lineY, ruleY, text, dot } from '@tanstack/charts';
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

	// Round integer gridlines on the 1–5 score scale (Growth-of-100
	// grammar): cover the data, always at least three lines, clamped to the
	// valid scale. Labels are each line's exact value.
	const gridlines = $derived.by((): number[] => {
		if (!hasData) return [3, 4, 5];
		let lo = Infinity;
		let hi = -Infinity;
		for (const p of points) {
			if (p.score < lo) lo = p.score;
			if (p.score > hi) hi = p.score;
		}
		let first = Math.max(1, Math.floor(lo));
		let last = Math.min(5, Math.ceil(hi));
		// At least three lines for the landing's even-spaced look.
		while (last - first < 2) {
			if (first > 1) first -= 1;
			else if (last < 5) last += 1;
			else break;
		}
		const out: number[] = [];
		for (let v = first; v <= last; v++) out.push(v);
		return out;
	});

	// Even spacing: domain = outer gridlines ± half a step.
	const yDomain = $derived.by(() => {
		if (gridlines.length === 0) return { min: 2.5, max: 5.5 };
		return { min: gridlines[0] - 0.5, max: gridlines[gridlines.length - 1] + 0.5 };
	});

	const gridlineLabels = $derived(
		gridlines.map((v) => ({
			x: points[0]?.date ?? new Date(0),
			y: v,
			label: String(v)
		}))
	);

	// Latest point: dot + score label (the end-of-line reading).
	const latest = $derived(hasData ? points[points.length - 1] : null);

	// Peak annotation (the "Max drawdown −18.6%" equivalent): highest score
	// and its month, colored by month-over-month direction.
	const peak = $derived.by(() => {
		if (!hasData) return null;
		let best = points[0];
		for (const p of points) if (p.score > best.score) best = p;
		const momDelta = points[points.length - 1].score - points[points.length - 2].score;
		return {
			point: best,
			momDelta,
			color: momDelta >= 0 ? CHROME.line : CHROME.negative,
			text: `Peak ${best.score.toFixed(2)} · ${best.date.toLocaleDateString('en-US', { month: 'short' })}`
		};
	});

	const definition = $derived(
		defineChart({
			marks: [
				ruleY(
					gridlines.map((v) => ({ y: v })),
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
				...(peak
					? [
							text(
								[
									{
										x: peak.point.date,
										y: yDomain.max - (yDomain.max - yDomain.min) * 0.08,
										label: peak.text
									}
								],
								{
									id: 'peak-label',
									x: 'x',
									y: 'y',
									text: 'label',
									fontSize: 10,
									fontWeight: 500,
									anchor: 'start',
									dx: 8,
									fill: peak.color
								}
							)
						]
					: []),
				lineY(points, {
					id: 'consensus',
					x: 'date',
					y: 'score',
					key: (d: { date: Date; score: number; total: number }) => d.date.getTime(),
					stroke: CHROME.line,
					strokeWidth: 1.75
				}),
				...(latest
					? [
							dot([latest], {
								id: 'latest',
								x: 'date',
								y: 'score',
								r: 3.5,
								fill: CHROME.line
							}),
							text(
								[
									{
										x: latest.date,
										y: latest.score,
										label: latest.score.toFixed(1)
									}
								],
								{
									id: 'latest-label',
									x: 'x',
									y: 'y',
									text: 'label',
									fontSize: 10,
									fontWeight: 500,
									anchor: 'start',
									dx: 10,
									fill: CHROME.line
								}
							)
						]
					: [])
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
