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
import { createMarkersOverlay, type ChartMarker, type MarkersOverlay } from '$lib/charts/markers-overlay';

type ChartType = 'area' | 'line' | 'candlestick' | 'histogram';

const SERIES_DEFS = {
	area: AreaSeries,
	line: LineSeries,
	candlestick: CandlestickSeries,
	histogram: HistogramSeries
} as const;

export interface ChartDataPoint {
	time: string | number;
	value?: number;
	open?: number;
	high?: number;
	low?: number;
	close?: number;
	color?: string;
	[key: string]: unknown;
}

export interface ChartActionParams {
	type: ChartType;
	data: ChartDataPoint[];
	seriesOptions?: Record<string, unknown>;
	chartOptions?: Record<string, unknown>;
	getBuffer?: () => ChartDataPoint[];
	/** Trade markers rendered as an HTML overlay (bypasses the #2002 marker bug). */
	markers?: ChartMarker[];
	/**
	 * Optional second series (line) drawn on its own invisible price scale —
	 * e.g. a benchmark index over an equity area. Both series share the time
	 * scale and crosshair; each autoscales independently so different ranges
	 * ($ equity vs index-100) stay comparable by shape.
	 */
	overlay?: {
		data: ChartDataPoint[];
		options?: Record<string, unknown>;
	};
	/**
	 * Volume histogram on a lower pane (pane index 1, ~20% of the chart
	 * height via stretch factors). Bars are colored per-point (up/down) by
	 * the caller — e.g. `candlesToVolume`.
	 */
	volume?: {
		data: ChartDataPoint[];
		options?: Record<string, unknown>;
	};
	/**
	 * Crosshair readout hook: fires on every crosshair move with the values
	 * under the cursor (null when it leaves the chart).
	 */
	onCrosshair?: (point: {
		time: string;
		value?: number;
		overlayValue?: number;
	} | null) => void;
}

type AnySeries = ISeriesApi<'Area' | 'Line' | 'Candlestick' | 'Histogram'>;

function toUnix(t: string | number): UTCTimestamp {
	if (typeof t === 'number') return t as UTCTimestamp;
	// Date-only strings (YYYY-MM-DD) need T00:00:00Z appended; full ISO
	// timestamps (already contain 'T') parse as-is. Without this guard, a
	// full ISO like 2026-07-21T14:30:00Z becomes ...ZT00:00:00Z → NaN.
	const iso = t.includes('T') ? t : t + 'T00:00:00Z';
	return Math.floor(new Date(iso).getTime() / 1000) as UTCTimestamp;
}

function mapData(pts: ChartDataPoint[]): Record<string, unknown>[] {
	return pts.map((d) => ({ ...d, time: toUnix(d.time) }));
}

export function chartAction(node: HTMLElement, params: ChartActionParams) {
	let chart: IChartApi | null = null;
	let series: AnySeries | null = null;
	let overlaySeries: AnySeries | null = null;
	let volumeSeries: AnySeries | null = null;
	let observer: ResizeObserver | null = null;
	let rafId = 0;
	let disposed = false;
	let built = false;
	let current = params;
	let overlay: MarkersOverlay | null = null;
	let lastType: ChartType | undefined;
	let lastInputData: ChartDataPoint[] | undefined;
	let lastOverlayData: ChartDataPoint[] | undefined;
	let lastVolumeData: ChartDataPoint[] | undefined;

	function ensureSeries(type: ChartType) {
		if (!chart) return;
		if (series && lastType === type) return;
		if (series) {
			chart.removeSeries(series);
			series = null;
		}
		series = chart.addSeries(SERIES_DEFS[type], (current.seriesOptions ?? {}) as never) as AnySeries;
		lastType = type;
		lastInputData = undefined;
	}

	/** Create/remove the benchmark overlay line to match current.overlay. */
	function ensureOverlay() {
		if (!chart) return;
		const want = current.overlay;
		if (want) {
			if (!overlaySeries) {
				// priceScaleId '' = invisible overlay scale (v5 idiom) — the line
				// autoscales to its own range without fighting the primary axis.
				const overlayOpts = (want.options ?? {}) as Record<string, unknown>;
				overlaySeries = chart.addSeries(LineSeries, {
					priceScaleId: '',
					lineWidth: 1,
					...overlayOpts
				}) as AnySeries;
				lastOverlayData = undefined;
			} else {
				overlaySeries.applyOptions((want.options ?? {}) as never);
			}
		} else if (overlaySeries) {
			chart.removeSeries(overlaySeries);
			overlaySeries = null;
			lastOverlayData = undefined;
		}
	}

	/** Create/remove the volume histogram pane to match current.volume. */
	function ensureVolume() {
		if (!chart) return;
		const want = current.volume;
		if (want && want.data.length > 0) {
			if (!volumeSeries) {
				const volumeOpts = {
					priceFormat: { type: 'volume' as const },
					lastValueVisible: false,
					priceLineVisible: false,
					...(want.options ?? {})
				};
				// paneIndex 1 = lower pane (v5 panes API).
				volumeSeries = chart.addSeries(HistogramSeries, volumeOpts as never, 1) as AnySeries;
				lastVolumeData = undefined;
				// 4:1 stretch ≈ 80% price / 20% volume.
				const panes = chart.panes();
				if (panes.length > 1) {
					panes[0].setStretchFactor(4);
					panes[1].setStretchFactor(1);
				}
			} else {
				volumeSeries.applyOptions((want.options ?? {}) as never);
			}
		} else if (volumeSeries) {
			chart.removeSeries(volumeSeries);
			volumeSeries = null;
			lastVolumeData = undefined;
		}
	}

	function applyVolumeData() {
		if (!volumeSeries || !current.volume || current.volume.data === lastVolumeData) return;
		lastVolumeData = current.volume.data;
		volumeSeries.setData(mapData(current.volume.data) as never);
	}

	function applyData() {
		if (!series || current.data === lastInputData) return;
		lastInputData = current.data;
		series.setData(mapData(current.data) as never);
		chart?.timeScale().fitContent();
	}

	function applyOverlayData() {
		if (!overlaySeries || !current.overlay || current.overlay.data === lastOverlayData) return;
		lastOverlayData = current.overlay.data;
		overlaySeries.setData(mapData(current.overlay.data) as never);
	}

	/** Wire the crosshair readout hook (once per chart instance). */
	function subscribeCrosshair() {
		if (!chart || !current.onCrosshair) return;
		chart.subscribeCrosshairMove((param) => {
			const cb = current.onCrosshair;
			if (!cb) return;
			if (!param.time || !series) {
				cb(null);
				return;
			}
			const main = param.seriesData.get(series) as { value?: number; close?: number } | undefined;
			const over = overlaySeries
				? (param.seriesData.get(overlaySeries) as { value?: number } | undefined)
				: undefined;
			cb({
				time: String(param.time),
				value: main?.value ?? main?.close,
				overlayValue: over?.value
			});
		});
	}

	/** Create / update / destroy the markers overlay to match current.markers. */
	function syncOverlay() {
		const want = current.markers?.length ? current.markers : null;
		if (want && chart && series) {
			if (overlay) overlay.update(want);
			else overlay = createMarkersOverlay(chart, series, node, want);
		} else if (overlay) {
			overlay.destroy();
			overlay = null;
		}
	}

	function build() {
		if (chart || disposed) return;
		chart = createChart(node, {
			autoSize: true,
			layout: { background: { type: ColorType.Solid, color: 'transparent' } },
			rightPriceScale: { borderVisible: false },
			timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
			crosshair: { mode: CrosshairMode.Normal },
			...(current.chartOptions ?? {})
		});
		ensureSeries(current.type);
		ensureOverlay();
		ensureVolume();
		applyData();
		applyOverlayData();
		applyVolumeData();
		built = true;
		if (current.getBuffer) startLoop();
		subscribeCrosshair();
		syncOverlay();
	}

	function create() {
		const rect = node.getBoundingClientRect();
		if (rect.width > 0 && rect.height > 0) {
			build();
			return;
		}
		observer = new ResizeObserver((entries) => {
			if (disposed) return;
			const entry = entries[0];
			if (entry && entry.contentRect.width > 0 && entry.contentRect.height > 0) {
				observer?.disconnect();
				observer = null;
				build();
			}
		});
		observer.observe(node);
	}

	function startLoop() {
		if (rafId || !current.getBuffer || !built) return;
		const tick = () => {
			rafId = 0;
			const buf = current.getBuffer?.();
			if (buf && buf.length && series) {
				// Drain in FIFO order. LWC requires non-decreasing time, so
				// every pending bar must be applied — never just the last one.
				for (const point of buf) {
					series.update({ ...point, time: toUnix(point.time) } as never);
				}
				buf.length = 0;
			}
			if (current.getBuffer) rafId = requestAnimationFrame(tick);
		};
		rafId = requestAnimationFrame(tick);
	}

	function stopLoop() {
		if (rafId) cancelAnimationFrame(rafId);
		rafId = 0;
	}

	function update(next: ChartActionParams) {
		current = next;
		if (!built) return;
		chart?.applyOptions((current.chartOptions ?? {}) as never);
		ensureSeries(current.type);
		ensureOverlay();
		ensureVolume();
		series?.applyOptions((current.seriesOptions ?? {}) as never);
		applyData();
		applyOverlayData();
		applyVolumeData();
		if (current.getBuffer) startLoop();
		else stopLoop();
		syncOverlay();
	}

	function destroy() {
		disposed = true;
		stopLoop();
		overlay?.destroy();
		overlay = null;
		observer?.disconnect();
		observer = null;
		chart?.remove();
		chart = null;
		series = null;
		overlaySeries = null;
		volumeSeries = null;
	}

	create();

	return { update, destroy };
}
