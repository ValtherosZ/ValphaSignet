<script lang="ts">
	import { defineChart, lineY, rect, ruleY, text } from '@tanstack/charts';
	import { Chart } from '@tanstack/charts/svelte';
	import { tooltip } from '@tanstack/charts/tooltip';
	import { scaleLinear } from '@tanstack/charts/scales/linear';
	import { resolveCssVar } from '$lib/charts/theme-colors.svelte';
	import { scaleUtc } from 'd3-scale';
	import { t, lang, locale } from '$lib/i18n';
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
	// (teal = portfolio, muted = benchmark/gridline numbers, hairline = grid).
	const colors = $derived.by(() => {
		void containerEl;
		return {
			portfolio: resolveCssVar('--chart-1', '#10b981', containerEl),
			benchmark: resolveCssVar('--muted-foreground', '#94a3b8', containerEl),
			hairline: resolveCssVar('--border', '#e2e8f0', containerEl),
			// NOTE: --red-500 doesn't exist in globals.css — --chart-5 is the
			// theme's chart red (the old name always fell to the fallback).
			ddRed: resolveCssVar('--chart-5', '#ef4444', containerEl)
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

	// Raw extent across both series — gridlines are chosen from this, the
	// domain then aligns to them (landing grammar: even spacing, round values).
	const dataExtent = $derived.by(() => {
		if (!hasData) return null;
		let lo = Infinity;
		let hi = -Infinity;
		for (const s of [growth, growthBm]) {
			for (const p of s) {
				if (p.value < lo) lo = p.value;
				if (p.value > hi) hi = p.value;
			}
		}
		if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
		return { lo, hi };
	});

	// Landing look: round-value gridlines (100/110/120-style) — multiples of
	// a nice step covering the data; 100 is always on a line when in range,
	// and each label is its line's exact value.
	const gridlines = $derived.by((): number[] => {
		const ext = dataExtent;
		if (!ext) return [];
		const span = ext.hi - ext.lo || 1;
		const step = span <= 15 ? 5 : span <= 40 ? 10 : 25;
		const out: number[] = [];
		for (let v = Math.floor(ext.lo / step) * step; v <= Math.ceil(ext.hi / step) * step; v += step) {
			out.push(v);
		}
		return out;
	});

	// Y domain stretched to the outer gridlines ± half a step so the lines
	// sit evenly (like the landing's 100/110/120 spacing). Also used to span
	// the drawdown window rect so it aligns with the plot exactly.
	const yDomain = $derived.by(() => {
		if (gridlines.length === 0) return { min: 90, max: 110 };
		const step = gridlines.length > 1 ? gridlines[1] - gridlines[0] : 10;
		return {
			min: gridlines[0] - step / 2,
			max: gridlines[gridlines.length - 1] + step / 2
		};
	});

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
		return {
			dd: worstDd,
			// Dates, not ms — temporal scales require Date channel values.
			from: growth[worstPeakIdx].date,
			to: growth[worstTroughIdx].date,
			labelX: growth[worstTroughIdx].date,
			labelY: yDomain.max - (yDomain.max - yDomain.min) * 0.06
		};
	});

	// Gridline numbers: tiny labels at the left edge of each rule — the
	// exact line value (round by construction, no Math.round mismatch).
	const gridlineLabels = $derived(
		gridlines.map((v) => ({
			x: growth[0]?.date ?? new Date(0),
			y: v,
			label: String(v)
		}))
	);

	// Landing header detail: the actual date window, e.g. "2 Jan — 14 Aug 2026".
	// Locale follows the UI language (was hardcoded en-US).
	const dateRange = $derived.by(() => {
		if (!hasData) return '';
		const l = locale($lang);
		const dayMonth = new Intl.DateTimeFormat(l, { day: 'numeric', month: 'short' });
		const dayMonthYear = new Intl.DateTimeFormat(l, {
			day: 'numeric',
			month: 'short',
			year: 'numeric'
		});
		const first = growth[0].date;
		const last = growth[growth.length - 1].date;
		return `${dayMonth.format(first)} — ${dayMonthYear.format(last)}`;
	});

	const definition = $derived(
		defineChart({
			marks: [
				// Drawdown window — in data space so it aligns with the curve
				// regardless of the chart's internal margins.
				...(ddWindow
					? [
							rect(
								[
									{
										x1: ddWindow.from,
										x2: ddWindow.to,
										y1: yDomain.min,
										y2: yDomain.max
									}
								],
								{
									id: 'dd-window',
									x1: 'x1',
									x2: 'x2',
									y1: 'y1',
									y2: 'y2',
									fill: colors.benchmark,
									fillOpacity: 0.06
								}
							),
							text(
								[
									{
										x: ddWindow.labelX,
										y: ddWindow.labelY,
										label: `Max drawdown ${pct(ddWindow.dd)}`
									}
								],
								{
									id: 'dd-label',
									x: 'x',
									y: 'y',
									text: 'label',
									fontSize: 10,
									fontWeight: 500,
									anchor: 'start',
									dx: 8,
									fill: colors.ddRed
								}
							)
						]
					: []),
				// Landing gridlines + tiny left numbers (default y axis is off).
				ruleY(
					gridlines.map((v) => ({ y: v })),
					{
						id: 'gridlines',
						y: 'y',
						stroke: colors.hairline,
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
					fill: colors.benchmark,
					anchor: 'end',
					dx: -6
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
					: []),
				lineY(growth, {
					id: 'portfolio',
					x: 'date',
					y: 'value',
					key: (d: { date: Date; value: number }) => d.date.getTime(),
					stroke: colors.portfolio,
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
							new Date(v).toLocaleDateString(locale($lang), { month: 'short' })
					}
				}
			},
			// Y scale kept (rect/lines need it) but the visible axis is off —
			// the ruleY/text marks above carry the landing's gridline look.
			y: { scale: scaleLinear, grid: false, axis: false },
			tooltip
		})
	);

	function pct(n: number | null): string {
		return n === null ? '—' : `${n >= 0 ? '+' : ''}${(n * 100).toFixed(1)}%`;
	}
	const pctClass = (n: number | null) =>
		n === null ? 'text-muted-foreground' : n >= 0 ? 'text-emerald-600' : 'text-red-500';
</script>

<div bind:this={containerEl} class="relative w-full">
	{#if !hasData}
		<div
			class="flex items-center justify-center text-sm text-muted-foreground"
			style="height: {height}px"
		>
			{$t('page.analytics.growthEmpty')}
		</div>
	{:else}
		<!-- Header: range label + live legend chips (landing 05 Review parity) -->
		<div class="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
			<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">
				{$t('page.analytics.growthOf100')}{dateRange ? ' · ' + dateRange : rangeLabel ? ' · ' + rangeLabel : ''}
			</p>
			<div class="flex items-center gap-5">
				<span class="flex items-center gap-2 text-xs text-muted-foreground">
					<span class="h-[2px] w-4 rounded-full bg-chart-1"></span>
					{$t('page.analytics.portfolio')} <span class="font-medium tabular-nums text-foreground {pctClass(portfolioReturn)}">{pct(portfolioReturn)}</span>
				</span>
				{#if growthBm.length >= 2}
					<span class="flex items-center gap-2 text-xs text-muted-foreground">
						<span class="h-[2px] w-4 rounded-full bg-muted-foreground"></span>
						{benchmarkSymbol} <span class="font-medium tabular-nums text-foreground {pctClass(benchmarkReturn)}">{pct(benchmarkReturn)}</span>
					</span>
				{/if}
			</div>
		</div>

		<Chart {definition} {height} ariaLabel="Growth of 100 versus benchmark" />
	{/if}
</div>
