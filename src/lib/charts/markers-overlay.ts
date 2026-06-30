import type { IChartApi, ISeriesApi, Time, UTCTimestamp } from 'lightweight-charts';

/**
 * A trade marker pinned to a specific price/time on the chart.
 *
 * Rendered as an HTML overlay (not via the library's built-in markers) so the
 * tip is re-derived from the live price/time -> pixel mapping on every pan/zoom.
 * This sidesteps tradingview/lightweight-charts#2002, where built-in markers
 * with `size > 1` drift off their price point when zoomed.
 */
export interface ChartMarker {
	/** Candle-grid time: a 'YYYY-MM-DD' date string or a unix-seconds timestamp. */
	time: string | number;
	/** Price (y) the marker tip is anchored to. */
	price: number;
	/** Arrow direction. 'up' = buy/entry, 'down' = sell/exit. */
	direction: 'up' | 'down';
	/** Optional text label rendered beside the arrow. */
	label?: string;
	/** Position/trade quantity (tooltip). */
	quantity?: number;
	/** Realized P&L for a sell marker (tooltip). */
	pnl?: number;
	/** Realized P&L percent for a sell marker (tooltip). */
	pnlPercent?: number;
	/** Entry (average) price for a sell marker (tooltip). */
	entryPrice?: number;
}

export interface MarkersOverlay {
	update(markers: ChartMarker[]): void;
	destroy(): void;
}

function toUnix(t: string | number): Time {
	if (typeof t === 'number') return t as UTCTimestamp;
	// Date-only string -> unix seconds at 00:00Z (matches the daily candle grid).
	return Math.floor(new Date(t + 'T00:00:00Z').getTime() / 1000) as UTCTimestamp;
}

const ARROW_UP_POINTS = '7,0 14,11 9,11 9,18 5,18 5,11 0,11';
const ARROW_DOWN_POINTS = '7,18 0,7 5,7 5,0 9,0 9,7 14,7';

const STYLES = `
.vsl-markers-overlay { position:absolute; inset:0; pointer-events:none; overflow:hidden; z-index:1; }
.vsl-marker { position:absolute; width:14px; height:18px; pointer-events:auto; cursor:pointer; filter: drop-shadow(0 1px 2px rgba(0,0,0,.55)); }
.vsl-marker--up { color: var(--chart-1, #10b981); }
.vsl-marker--down { color: var(--chart-5, #ef4444); }
.vsl-marker__svg { display:block; width:14px; height:18px; transition: transform .08s ease; transform-origin:50% 50%; }
.vsl-marker__svg polygon { fill: currentColor; stroke: rgba(0,0,0,.5); stroke-width:1; stroke-linejoin:round; }
.vsl-marker:hover .vsl-marker__svg { transform: scale(1.18); }
.vsl-marker__label { position:absolute; left:50%; transform:translateX(-50%); font-size:9px; font-weight:700; line-height:1; padding:2px 4px; border-radius:4px; color:#fff; background:currentColor; white-space:nowrap; pointer-events:none; letter-spacing:.03em; box-shadow:0 1px 2px rgba(0,0,0,.4); }
.vsl-marker--up .vsl-marker__label { top:100%; margin-top:3px; }
.vsl-marker--down .vsl-marker__label { bottom:100%; margin-bottom:3px; }
.vsl-markers-tooltip { position:absolute; pointer-events:none; z-index:10; min-width:128px; background: var(--popover,#0a0a0a); color: var(--popover-foreground,#fafafa); border:1px solid var(--border,#27272a); border-radius:6px; padding:6px 8px; font-size:11px; line-height:1.45; box-shadow:0 6px 18px rgba(0,0,0,.45); white-space:nowrap; opacity:0; transition:opacity .1s ease; }
.vsl-markers-tooltip--visible { opacity:1; }
.vsl-markers-tooltip__title { display:flex; align-items:center; gap:5px; font-weight:600; margin-bottom:3px; }
.vsl-markers-tooltip__dot { width:7px; height:7px; border-radius:50%; display:inline-block; }
.vsl-markers-tooltip__row { display:flex; justify-content:space-between; gap:14px; }
.vsl-markers-tooltip__row > span:first-child { color: var(--muted-foreground,#a1a1aa); }
.vsl-markers-tooltip__pnl--pos { color: var(--chart-1,#10b981); font-weight:600; }
.vsl-markers-tooltip__pnl--neg { color: var(--chart-5,#ef4444); font-weight:600; }
`;

function ensureStylesheet(): void {
	if (typeof document === 'undefined') return;
	if (document.getElementById('vsl-markers-css')) return;
	const style = document.createElement('style');
	style.id = 'vsl-markers-css';
	style.textContent = STYLES;
	document.head.appendChild(style);
}

function escapeHtml(s: string): string {
	return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

function dateLabel(t: string | number): string {
	return typeof t === 'string' ? t : new Date(t * 1000).toISOString().slice(0, 10);
}

function money(v?: number): string {
	return v == null ? '\u2014' : '$' + v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function qty(v?: number): string {
	return v == null ? '\u2014' : v.toLocaleString();
}

function tooltipHTML(m: ChartMarker): string {
	const date = dateLabel(m.time);
	if (m.direction === 'up') {
		return (
			`<div class="vsl-markers-tooltip__title"><span class="vsl-markers-tooltip__dot" style="background:var(--chart-1,#10b981)"></span>Buy${m.label ? ' \u00b7 ' + escapeHtml(m.label) : ''}</div>` +
			`<div class="vsl-markers-tooltip__row"><span>Date</span><span>${date}</span></div>` +
			`<div class="vsl-markers-tooltip__row"><span>Price</span><span>${money(m.price)}</span></div>` +
			(m.quantity != null ? `<div class="vsl-markers-tooltip__row"><span>Qty</span><span>${qty(m.quantity)}</span></div>` : '')
		);
	}
	const pos = (m.pnl ?? 0) >= 0;
	const pnlCls = pos ? 'vsl-markers-tooltip__pnl--pos' : 'vsl-markers-tooltip__pnl--neg';
	const pnlStr = m.pnl != null ? `${pos ? '+' : ''}${money(m.pnl)}` : '\u2014';
	const pctStr = m.pnlPercent != null ? `${pos ? '+' : ''}${m.pnlPercent.toFixed(2)}%` : '';
	return (
		`<div class="vsl-markers-tooltip__title"><span class="vsl-markers-tooltip__dot" style="background:var(--chart-5,#ef4444)"></span>Sell${m.label ? ' \u00b7 ' + escapeHtml(m.label) : ''}</div>` +
		`<div class="vsl-markers-tooltip__row"><span>Date</span><span>${date}</span></div>` +
		`<div class="vsl-markers-tooltip__row"><span>Exit</span><span>${money(m.price)}</span></div>` +
		(m.entryPrice != null ? `<div class="vsl-markers-tooltip__row"><span>Entry</span><span>${money(m.entryPrice)}</span></div>` : '') +
		(m.quantity != null ? `<div class="vsl-markers-tooltip__row"><span>Qty</span><span>${qty(m.quantity)}</span></div>` : '') +
		(m.pnl != null ? `<div class="vsl-markers-tooltip__row"><span>P&amp;L</span><span class="${pnlCls}">${pnlStr}${pctStr ? ' (' + pctStr + ')' : ''}</span></div>` : '')
	);
}

interface MarkerNode {
	el: HTMLDivElement;
	marker: ChartMarker;
	onEnter: () => void;
}

/**
 * Mount an HTML overlay of trade markers on top of a lightweight-chart.
 *
 * `container` must be the chart's positioned container (the same node passed
 * to `createChart`). The overlay is `pointer-events: none` (so it never blocks
 * chart panning) except for the markers themselves, which are hoverable to
 * reveal a tooltip. Each marker's tip is anchored exactly at
 * `(timeToCoordinate(time), priceToCoordinate(price))` and repositioned on
 * every visible-range / size change, so it cannot drift (#2002-proof).
 */
export function createMarkersOverlay(
	chart: IChartApi,
	series: ISeriesApi<'Area' | 'Line' | 'Candlestick' | 'Histogram'>,
	container: HTMLElement,
	initial: ChartMarker[]
): MarkersOverlay {
	ensureStylesheet();

	const overlay = document.createElement('div');
	overlay.className = 'vsl-markers-overlay';
	container.appendChild(overlay);

	const tooltip = document.createElement('div');
	tooltip.className = 'vsl-markers-tooltip';
	container.appendChild(tooltip);

	let current = initial;
	let nodes: MarkerNode[] = [];

	function show(marker: ChartMarker, el: HTMLElement): void {
		tooltip.innerHTML = tooltipHTML(marker);
		tooltip.classList.add('vsl-markers-tooltip--visible');
		placeTooltip(el);
	}

	function hide(): void {
		tooltip.classList.remove('vsl-markers-tooltip--visible');
	}

	function placeTooltip(el: HTMLElement): void {
		const eb = el.getBoundingClientRect();
		const cb = container.getBoundingClientRect();
		const tw = tooltip.offsetWidth;
		const th = tooltip.offsetHeight;
		let left = eb.left - cb.left + eb.width / 2 - tw / 2;
		let top = eb.top - cb.top - th - 8;
		if (top < 4) top = eb.top - cb.top + eb.height + 8;
		if (left < 4) left = 4;
		const maxLeft = cb.width - 4 - tw;
		if (left > maxLeft) left = maxLeft;
		tooltip.style.left = `${left}px`;
		tooltip.style.top = `${top}px`;
	}

	function build(): void {
		for (const n of nodes) {
			n.el.removeEventListener('mouseenter', n.onEnter);
			n.el.removeEventListener('mouseleave', hide);
		}
		overlay.replaceChildren();
		nodes = current.map((marker) => {
			const el = document.createElement('div');
			el.className = 'vsl-marker ' + (marker.direction === 'up' ? 'vsl-marker--up' : 'vsl-marker--down');
			const points = marker.direction === 'up' ? ARROW_UP_POINTS : ARROW_DOWN_POINTS;
			el.innerHTML =
				`<svg class="vsl-marker__svg" viewBox="0 0 14 18"><polygon points="${points}" /></svg>` +
				(marker.label ? `<div class="vsl-marker__label">${escapeHtml(marker.label)}</div>` : '');
			const onEnter = () => show(marker, el);
			el.addEventListener('mouseenter', onEnter);
			el.addEventListener('mouseleave', hide);
			overlay.appendChild(el);
			return { el, marker, onEnter };
		});
		position();
	}

	function position(): void {
		const ts = chart.timeScale();
		const visible: { node: MarkerNode; x: number; y: number }[] = [];
		for (const node of nodes) {
			const x = ts.timeToCoordinate(toUnix(node.marker.time));
			const y = series.priceToCoordinate(node.marker.price);
			if (x === null || y === null) {
				node.el.style.display = 'none';
				continue;
			}
			node.el.style.display = '';
			visible.push({ node, x, y });
		}
		// De-overlap: bucket by rounded x (~3px grid) and fan vertically away
		// from the candle so same-day markers don't stack on top of each other.
		const buckets = new Map<number, { node: MarkerNode; x: number; y: number }[]>();
		for (const v of visible) {
			const key = Math.round(v.x / 3);
			const arr = buckets.get(key);
			if (arr) arr.push(v);
			else buckets.set(key, [v]);
		}
		for (const arr of buckets.values()) {
			arr.sort((a, b) => a.y - b.y);
			arr.forEach((v, idx) => {
				const offset = idx * 22;
				const dy = v.node.marker.direction === 'up' ? offset : -offset;
				v.node.el.style.left = `${v.x}px`;
				v.node.el.style.top = `${v.y + dy}px`;
				v.node.el.style.transform =
					v.node.marker.direction === 'up' ? 'translate(-50%, 0)' : 'translate(-50%, -100%)';
			});
		}
	}

	const onRange = () => position();
	chart.timeScale().subscribeVisibleLogicalRangeChange(onRange);
	chart.timeScale().subscribeVisibleTimeRangeChange(onRange);
	const ro = new ResizeObserver(() => position());
	ro.observe(container);

	build();

	return {
		update(next: ChartMarker[]): void {
			current = next;
			build();
		},
		destroy(): void {
			for (const n of nodes) {
				n.el.removeEventListener('mouseenter', n.onEnter);
				n.el.removeEventListener('mouseleave', hide);
			}
			chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange);
			chart.timeScale().unsubscribeVisibleTimeRangeChange(onRange);
			ro.disconnect();
			overlay.remove();
			tooltip.remove();
			nodes = [];
		}
	};
}
