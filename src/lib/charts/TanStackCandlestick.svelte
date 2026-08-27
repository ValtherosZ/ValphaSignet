<script lang="ts">
	/**
	 * TanStack Charts candlestick (trial/evaluation component).
	 *
	 * Composed per the official "Intervals and Financial" guide: a high-low
	 * wick (`link`) plus an open-close body (`rect` with x1/x2 interval so
	 * bars have width on the continuous time axis). Direction color flows
	 * through the `color` channel into an ordinal scale — same theme tokens
	 * as LightweightChart (--lc-up / --lc-down).
	 *
	 * The definition is `$derived`, so new `data` produces a new definition
	 * and the runtime performs a keyed reconcile (their documented update
	 * path). Fed by the charts-lab route for the side-by-side comparison
	 * against the production lightweight-charts candlestick.
	 */
	import { defineChart, link, rect } from '@tanstack/charts';
	import { Chart } from '@tanstack/charts/svelte';
	import { scaleLinear } from '@tanstack/charts/scales/linear';
	import { scaleOrdinal } from '@tanstack/charts/scales/ordinal';
	import { tooltip } from '@tanstack/charts/tooltip';
	import { scaleUtc } from 'd3-scale';
	import { resolveCssVar } from '$lib/charts/theme-colors.svelte';

	export interface CandleRow {
		date: Date;
		open: number;
		high: number;
		low: number;
		close: number;
	}

	interface Props {
		data?: CandleRow[];
		height?: number;
		className?: string;
	}

	let { data = [], height = 400, className = '' }: Props = $props();

	let containerEl = $state<HTMLDivElement | null>(null);

	const theme = $derived.by(() => {
		void containerEl; // re-resolve when the container mounts
		const up = resolveCssVar('--lc-up', '#10b981', containerEl);
		const down = resolveCssVar('--lc-down', '#94a3b8', containerEl);
		const wick = resolveCssVar('--lc-axis', '#cbd5e1', containerEl);
		return { up, down, wick };
	});

	/** Body occupies 80% of a daily slot on the time axis. */
	const BODY_MS = 0.8 * 86_400_000;

	const definition = $derived(
		defineChart({
			marks: [
				link(data, {
					id: 'wick',
					x1: 'date',
					x2: 'date',
					y1: 'low',
					y2: 'high',
					stroke: theme.wick,
					strokeWidth: 1
				}),
				rect(data, {
					id: 'body',
					// Dates, not ms — temporal scales require Date channel values.
					x1: (d: CandleRow) => d.date,
					x2: (d: CandleRow) => new Date(d.date.getTime() + BODY_MS),
					y1: 'open',
					y2: 'close',
					key: (d: CandleRow) => d.date.getTime(),
					color: (d: CandleRow) => (d.close >= d.open ? 'up' : 'down')
				})
			],
			x: { scale: scaleUtc, nice: true },
			y: { scale: scaleLinear, grid: true },
			color: {
				scale: () =>
					scaleOrdinal<string, string>().domain(['up', 'down']).range([theme.up, theme.down])
			},
			tooltip
		})
	);

	const resolvedHeight = $derived(typeof height === 'number' ? height : 400);
</script>

<div bind:this={containerEl} class={className} style="height: {resolvedHeight}px">
	{#if data.length}
		<Chart {definition} height={resolvedHeight} ariaLabel="OHLC candlestick chart" />
	{:else}
		<div class="flex h-full items-center justify-center text-sm text-muted-foreground">
			No data available
		</div>
	{/if}
</div>
