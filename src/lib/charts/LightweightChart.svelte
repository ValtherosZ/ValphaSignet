<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import {
		createChart,
		AreaSeries,
		LineSeries,
		CandlestickSeries,
		HistogramSeries,
		ColorType,
		CrosshairMode,
		type IChartApi,
		type ISeriesApi,
		type UTCTimestamp
	} from 'lightweight-charts';
	import { theme } from '$lib/store/theme.svelte';
	import { cn } from '$lib/utils';

	type ChartType = 'area' | 'line' | 'candlestick' | 'histogram';

	interface DataPoint {
		time: string | number;
		value?: number;
		open?: number;
		high?: number;
		low?: number;
		close?: number;
		color?: string;
		[key: string]: unknown;
	}

	interface Props {
		data?: DataPoint[];
		type?: ChartType;
		color?: string;
		upColor?: string;
		downColor?: string;
		lineWidth?: number;
		height?: number | string;
		className?: string;
		valuePrefix?: string;
	}

	let {
		data = [],
		type = 'area',
		color = '#f97316',
		upColor = '#10b981',
		downColor = '#94a3b8',
		lineWidth = 2,
		height = 260,
		className = '',
		valuePrefix = ''
	}: Props = $props();

	let container: HTMLDivElement;
	let chart: IChartApi | null = null;
	let series: ISeriesApi<'Area' | 'Line' | 'Candlestick' | 'Histogram'> | null = null;
	let firstData = true;

	const SERIES_DEFS = {
		area: AreaSeries,
		line: LineSeries,
		candlestick: CandlestickSeries,
		histogram: HistogramSeries
	} as const;

	function toUnix(t: string | number): UTCTimestamp {
		if (typeof t === 'number') return t as UTCTimestamp;
		return Math.floor(new Date(t + 'T00:00:00Z').getTime() / 1000) as UTCTimestamp;
	}

	function mapData(pts: DataPoint[]): Record<string, unknown>[] {
		return pts.map((d) => ({ ...d, time: toUnix(d.time) }));
	}

	function themeLayout() {
		const isDark = theme.current === 'dark';
		return {
			background: { type: ColorType.Solid, color: 'transparent' },
			textColor: isDark ? '#94a3b8' : '#6b7280',
			fontFamily: 'inherit'
		};
	}

	function themeGrid() {
		const opacity = theme.current === 'dark' ? 0.1 : 0.15;
		return {
			vertLines: { color: `rgba(148,163,184,${opacity})` },
			horzLines: { color: `rgba(148,163,184,${opacity})` }
		};
	}

	function seriesOptions() {
		const base: Record<string, unknown> = {
			lineWidth,
			priceFormat: valuePrefix
				? { type: 'price' as const, prefix: valuePrefix }
				: undefined
		};
		switch (type) {
			case 'area':
				return { ...base, color, lineColor: color, topColor: `${color}59`, bottomColor: `${color}00` };
			case 'line':
				return { ...base, color, lineColor: color };
			case 'candlestick':
				return { ...base, upColor, downColor, borderUpColor: upColor, borderDownColor: downColor, wickUpColor: upColor, wickDownColor: downColor };
			case 'histogram':
				return { ...base, color };
			default:
				return base;
		}
	}

	onMount(() => {
		chart = createChart(container, {
			autoSize: true,
			layout: themeLayout(),
			grid: themeGrid(),
			rightPriceScale: { borderVisible: false },
			timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
			crosshair: { mode: CrosshairMode.Normal }
		});

		series = chart.addSeries(SERIES_DEFS[type], seriesOptions());
	});

	onDestroy(() => {
		chart?.remove();
		chart = null;
		series = null;
	});

	$effect(() => {
		if (series && data) {
			series.setData(mapData(data) as never);
			if (firstData) {
				chart?.timeScale().fitContent();
				firstData = false;
			}
		}
	});

	$effect(() => {
		series?.applyOptions(seriesOptions() as never);
	});

	$effect(() => {
		theme.current;
		chart?.applyOptions({ layout: themeLayout(), grid: themeGrid() });
	});

	const resolvedHeight = $derived(typeof height === 'number' ? `${height}px` : height);
</script>

<div bind:this={container} class={cn('w-full', className)} style="height: {resolvedHeight}"></div>
