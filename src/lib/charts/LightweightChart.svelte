<script lang="ts">
	import { ColorType, CrosshairMode } from 'lightweight-charts';
	import { chartAction, type ChartActionParams, type ChartDataPoint } from '$lib/actions/chart';
	import type { ChartMarker } from '$lib/charts/markers-overlay';
	import { resolveCssVar } from '$lib/charts/theme-colors.svelte';
	import { cn } from '$lib/utils';

	type ChartType = 'area' | 'line' | 'candlestick' | 'histogram';

	/** Crosshair readout payload (values under the cursor). */
	export interface CrosshairPoint {
		time: string;
		value?: number;
		overlayValue?: number;
	}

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
		getBuffer?: () => ChartDataPoint[];
	/** Second series (line) on an invisible own price scale — e.g. SPY over equity. */
	overlay?: ChartDataPoint[];
	overlayColor?: string;
	overlayWidth?: number;
	/** Volume histogram on a lower pane (bars colored per-point by the caller). */
	volume?: ChartDataPoint[];
	volumeOptions?: Record<string, unknown>;
		/** Fires with the values under the crosshair (null when it leaves). */
		onCrosshair?: (point: CrosshairPoint | null) => void;
		/** Escape hatch: deep-merged over the computed theme series options. */
		seriesOptions?: Record<string, unknown>;
	}

	let {
		data = [],
		type = 'area',
		color,
		upColor,
		downColor,
		lineWidth = 2,
		height = 260,
		className = '',
		valuePrefix = '',
		markers = [],
		getBuffer,
		overlay,
		overlayColor,
		overlayWidth = 1,
		volume,
		volumeOptions,
		onCrosshair,
		seriesOptions: seriesOptionsOverride
	}: Props = $props();

	let containerEl = $state<HTMLDivElement | null>(null);

	/** Resolve a chart token from the scoped (.dashboard-theme) container. */
	function lc(name: string, fallback: string): string {
		return resolveCssVar(name, fallback, containerEl);
	}

	function themeLayout() {
		return {
			background: { type: ColorType.Solid, color: 'transparent' },
			textColor: lc('--lc-text', '#6b7280'),
			fontFamily: 'inherit'
		};
	}

	function themeGrid() {
		const grid = lc('--lc-grid', 'rgba(148, 163, 184, 0.15)');
		return { vertLines: { color: grid }, horzLines: { color: grid } };
	}

	function themeFrame() {
		const axis = lc('--lc-axis', '#cbd5e1');
		const cross = lc('--lc-crosshair', '#94a3b8');
		return {
			crosshair: {
				mode: CrosshairMode.Normal,
				vertLine: { color: cross, labelBackgroundColor: cross },
				horzLine: { color: cross, labelBackgroundColor: cross }
			},
			rightPriceScale: { borderVisible: false, borderColor: axis },
			timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, borderColor: axis }
		};
	}

	function seriesOptions() {
		const line = color ?? lc('--lc-line', '#10b981');
		const up = upColor ?? lc('--lc-up', '#10b981');
		const down = downColor ?? lc('--lc-down', '#94a3b8');
		const base: Record<string, unknown> = {
			lineWidth,
			priceFormat: valuePrefix
				? { type: 'price' as const, prefix: valuePrefix }
				: undefined
		};
		switch (type) {
			case 'area':
				return {
					...base,
					color: line,
					lineColor: line,
					topColor: lc('--lc-area-top', `${line}59`),
					bottomColor: lc('--lc-area-bottom', `${line}00`)
				};
			case 'line':
				return { ...base, color: line, lineColor: line };
			case 'candlestick':
				return {
					...base,
					upColor: up,
					downColor: down,
					borderUpColor: up,
					borderDownColor: down,
					wickUpColor: up,
					wickDownColor: down
				};
			case 'histogram':
				return { ...base, color: line };
			default:
				return base;
		}
	}

	const params = $derived<ChartActionParams>({
		type,
		data,
		seriesOptions: { ...seriesOptions(), ...(seriesOptionsOverride ?? {}) },
		chartOptions: { layout: themeLayout(), grid: themeGrid(), ...themeFrame() },
		markers,
		getBuffer,
		overlay: overlay
			? {
					data: overlay,
					options: {
						lineWidth: overlayWidth,
						color: overlayColor ?? lc('--lc-overlay', '#f59e0b'),
						lineColor: overlayColor ?? lc('--lc-overlay', '#f59e0b'),
						lastValueVisible: false,
						priceLineVisible: false
					}
				}
			: undefined,
		volume: volume
			? {
					data: volume,
					options: volumeOptions
				}
			: undefined,
		onCrosshair
	});

	const resolvedHeight = $derived(typeof height === 'number' ? `${height}px` : height);
</script>

<div bind:this={containerEl} class={cn('relative w-full', className)} style="height: {resolvedHeight}">
	<div use:chartAction={params} class="absolute inset-0"></div>
</div>
