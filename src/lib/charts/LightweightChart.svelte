<script lang="ts">
	import { ColorType } from 'lightweight-charts';
	import { chartAction, type ChartActionParams, type ChartDataPoint } from '$lib/actions/chart';
	import type { ChartMarker } from '$lib/charts/markers-overlay';
	import { theme } from '$lib/store/theme.svelte';
	import { cn } from '$lib/utils';

	type ChartType = 'area' | 'line' | 'candlestick' | 'histogram';

	interface Props {
		data?: ChartDataPoint[];
		type?: ChartType;
		color?: string;
		upColor?: string;
		downColor?: string;
		lineWidth?: number;
		height?: number | string;
		className?: string;
		valuePrefix?: string;
		markers?: ChartMarker[];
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
		valuePrefix = '',
		markers = []
	}: Props = $props();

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

	const params = $derived<ChartActionParams>({
		type,
		data,
		seriesOptions: seriesOptions(),
		chartOptions: { layout: themeLayout(), grid: themeGrid() },
		markers
	});

	const resolvedHeight = $derived(typeof height === 'number' ? `${height}px` : height);
</script>

<div class={cn('relative w-full', className)} style="height: {resolvedHeight}">
	<div use:chartAction={params} class="absolute inset-0"></div>
</div>
