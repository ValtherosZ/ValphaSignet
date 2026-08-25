<script lang="ts">
	import * as Chart from '$lib/components/ui/chart';
	import { Area, AreaChart, LinearGradient } from 'layerchart';
	import { scaleUtc } from 'd3-scale';
	import { curveCatmullRom } from 'd3-shape';
	import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { onMount } from 'svelte';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import { nvdaCandles } from '$lib/data/portfolio';

	let { class: className = '' }: { class?: string } = $props();

	/* Mirror of the watchlist page's chart card: symbol · 1Y header, gradient
	   area chart on a UTC time axis, tooltip, trend footer. Data derives from
	   the nvdaCandles mock (closes) with FIXED synthetic weekday dates ending
	   at a constant — SSR and hydration agree (no Date.now() in render). */

	// 32 weekday sessions ending Fri 2026-08-14 (matches the mock's narrative).
	const END = new Date(2026, 7, 14);

	const series = $derived.by(() => {
		const out: { date: Date; price: number }[] = [];
		const cursor = new Date(END);
		for (let i = nvdaCandles.length - 1; i >= 0; i--) {
			const wd = cursor.getDay();
			if (wd !== 0 && wd !== 6) {
				out.unshift({ date: new Date(cursor), price: nvdaCandles[i].c });
			}
			cursor.setDate(cursor.getDate() - 1);
		}
		return out;
	});

	const first = series[0]?.price ?? 0;
	const last = series[series.length - 1]?.price ?? 0;
	const changePct = first > 0 ? ((last - first) / first) * 100 : 0;
	const isUp = changePct >= 0;

	// Same chart stack as the watchlist card: UTC time scale + smooth curve.
	const timeScale = scaleUtc();

	const chartConfig = {
		price: { label: 'Price', color: 'var(--ls-action-primary)' }
	} satisfies Chart.ChartConfig;

	function fmtPrice(v?: number): string {
		return v == null
			? '—'
			: '$' + v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	}
	function fmtPct(v: number): string {
		return `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
	}
	function fmtMonth(v: unknown): string {
		return v instanceof Date ? v.toLocaleDateString('en-US', { month: 'short' }) : String(v);
	}
	function fmtFull(v: unknown): string {
		return v instanceof Date
			? v.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
			: String(v);
	}

	// layerchart measures DOM geometry — client-only, skeleton during SSR
	// (same guard the watchlist and analytics pages use).
	let chartMounted = $state(false);
	onMount(() => {
		chartMounted = true;
	});
</script>

<div class={className}>
	<Card>
		<CardHeader class="pb-2">
			<CardTitle class="flex items-center gap-2">
				NVDA
				<span class="text-sm font-normal text-muted-foreground">NVIDIA Corp · 1Y</span>
			</CardTitle>
			<CardDescription>Illustrative demo data</CardDescription>
		</CardHeader>
		<CardContent>
			{#if !chartMounted}
				<Skeleton class="h-[200px] w-full" />
			{:else if series.length < 2}
				<div class="flex h-[200px] items-center justify-center text-center text-sm text-muted-foreground">
					Not enough price history.
				</div>
			{:else}
				<Chart.Container config={chartConfig} class="aspect-auto h-[200px] w-full">
					<AreaChart
						data={series}
						x="date"
						xScale={timeScale}
						yPadding={[0, 25]}
						series={[{ key: 'price', label: 'Price', color: 'var(--color-price)' }]}
						seriesLayout="stack"
						props={{ xAxis: { format: fmtMonth }, yAxis: { format: () => '' } }}
					>
						{#snippet tooltip()}
							<Chart.Tooltip indicator="dot" labelFormatter={fmtFull} valueFormatter={fmtPrice} />
						{/snippet}
						{#snippet marks({ context })}
							{#each context.series.visibleSeries as s (s.key)}
								{@const color = s.color ?? ''}
								<LinearGradient
									stops={[color, `color-mix(in lch, ${color} 10%, transparent)`]}
									vertical
								>
									{#snippet children({ gradient })}
										<Area
											seriesKey={s.key}
											curve={curveCatmullRom}
											fillOpacity={0.4}
											line={{ class: 'stroke-1' }}
											motion="tween"
											{...s.props}
											fill={gradient}
										/>
									{/snippet}
								</LinearGradient>
							{/each}
						{/snippet}
					</AreaChart>
				</Chart.Container>
			{/if}
		</CardContent>
		<CardFooter>
			<div class="flex items-center gap-2 text-sm leading-none font-medium">
				{#if isUp}
					<TrendingUp class="size-4 text-chart-1" />
				{:else}
					<TrendingDown class="size-4 text-chart-5" />
				{/if}
				{fmtPct(changePct)} over the period
				<span class="text-xs font-normal text-muted-foreground">· {fmtPrice(last)}</span>
			</div>
		</CardFooter>
	</Card>
</div>
