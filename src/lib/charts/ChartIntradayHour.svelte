<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { defineChart, lineY, ruleY, text, dot } from '@tanstack/charts';
	import { Chart } from '@tanstack/charts/svelte';
	import { tooltip } from '@tanstack/charts/tooltip';
	import { scaleLinear } from '@tanstack/charts/scales/linear';
	import { scaleUtc } from 'd3-scale';
	import { CHROME } from '$lib/charts/palette';
	import { historyQueryOptions } from '$lib/queries/history';

	interface Props {
		symbol: string;
		height?: number;
		className?: string;
	}

	let { symbol, height = 170, className = '' }: Props = $props();

	// Today's hourly candles (Yahoo via BFF; worker-cached). Freezes as the
	// last session's shape after the close / on weekends.
	const query = createQuery(() => historyQueryOptions(symbol, '1d', '60m'));

	const points = $derived(
		(query.data ?? [])
			.map((c) => ({ time: new Date(c.date), value: c.close }))
			.filter((p) => !Number.isNaN(p.time.getTime()) && Number.isFinite(p.value))
	);
	const hasData = $derived(points.length >= 2);

	// Day change (first→last hourly close) for the header chip.
	const dayChangePct = $derived(
		hasData && points[0].value > 0
			? (points[points.length - 1].value / points[0].value - 1) * 100
			: null
	);

	// Round $ gridlines (Growth-of-100 grammar): nice step from the price
	// span, 2–4 lines, labels are each line's exact value.
	const gridlines = $derived.by((): { v: number; label: string }[] => {
		if (!hasData) return [];
		let lo = Infinity;
		let hi = -Infinity;
		for (const p of points) {
			if (p.value < lo) lo = p.value;
			if (p.value > hi) hi = p.value;
		}
		const span = hi - lo || 1;
		const steps = [0.1, 0.25, 0.5, 1, 2.5, 5, 10, 25];
		const step = steps.find((s) => span / s <= 4) ?? 50;
		const decimals = step >= 1 ? (Number.isInteger(step) ? 0 : 1) : step >= 0.25 ? 1 : 2;
		const out: { v: number; label: string }[] = [];
		for (
			let v = Math.floor(lo / step) * step;
			v <= Math.ceil(hi / step) * step + 1e-9;
			v += step
		) {
			out.push({ v, label: v.toFixed(decimals) });
		}
		return out;
	});

	// Even spacing: domain = outer gridlines ± half a step.
	const yDomain = $derived.by(() => {
		if (gridlines.length === 0) return { min: 0, max: 1 };
		const step = gridlines.length > 1 ? gridlines[1].v - gridlines[0].v : 1;
		return {
			min: gridlines[0].v - step / 2,
			max: gridlines[gridlines.length - 1].v + step / 2
		};
	});

	const gridlineLabels = $derived(
		gridlines.map((g) => ({
			x: points[0]?.time ?? new Date(0),
			y: g.v,
			label: g.label
		}))
	);

	const latest = $derived(hasData ? points[points.length - 1] : null);

	const definition = $derived(
		defineChart({
			marks: [
				ruleY(
					gridlines.map((g) => ({ y: g.v })),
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
					id: 'price',
					x: 'time',
					y: 'value',
					key: (d: { time: Date; value: number }) => d.time.getTime(),
					stroke: CHROME.line,
					strokeWidth: 1.75
				}),
				...(latest
					? [
							dot([latest], { id: 'latest', x: 'time', y: 'value', r: 3.5, fill: CHROME.line }),
							text(
								[
									{
										x: latest.time,
										y: latest.value,
										label:
											'$' +
											latest.value.toLocaleString('en-US', {
												minimumFractionDigits: 2,
												maximumFractionDigits: 2
											})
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
				// Hug the session — nicening pulls edge ticks that duplicate hour
				// labels once thinned inside a half-width card.
				nice: false,
				axis: {
					line: false,
					ticks: {
						spacing: 110,
						size: 0,
						// Market timezone, not the browser's — the US session reads
						// 9 AM…4 PM everywhere.
						format: (v: number | string | Date) =>
							new Date(v).toLocaleTimeString('en-US', {
								hour: 'numeric',
								timeZone: 'America/New_York'
							})
					}
				}
			},
			y: { scale: scaleLinear, grid: false, axis: false },
			tooltip
		})
	);
</script>

<div class="w-full {className}">
	<div class="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
		<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">
			Today by hour · {symbol.toUpperCase()}
		</p>
		{#if dayChangePct !== null}
			<span
				class="text-xs font-medium tabular-nums {dayChangePct >= 0
					? 'text-emerald-600'
					: 'text-red-500'}"
			>
				{dayChangePct >= 0 ? '+' : '−'}{Math.abs(dayChangePct).toFixed(2)}% today
			</span>
		{/if}
	</div>

	{#if query.isPending}
		<div class="w-full animate-pulse rounded-md bg-muted" style="height: {height}px"></div>
	{:else if !hasData}
		<div
			class="flex items-center justify-center text-sm text-muted-foreground"
			style="height: {height}px"
		>
			No intraday data for {symbol.toUpperCase()} yet.
		</div>
	{:else}
		<div class="relative" style="height: {height}px">
			<Chart {definition} {height} ariaLabel="Intraday price by hour" />
		</div>
	{/if}
</div>
