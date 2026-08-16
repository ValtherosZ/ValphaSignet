/** Geometry helpers for the inline SVG mock charts. No runtime dependency. */

export interface PathOptions {
	pad?: number;
	/** Shared [min, max] so two series can be plotted on one scale. */
	domain?: [number, number];
}

function scale(values: number[], w: number, h: number, options: PathOptions) {
	const { pad = 1, domain } = options;
	const min = domain ? domain[0] : Math.min(...values);
	const max = domain ? domain[1] : Math.max(...values);
	const span = max - min || 1;
	const stepX = values.length > 1 ? (w - pad * 2) / (values.length - 1) : 0;
	return values.map((v, i) => ({
		x: pad + i * stepX,
		y: pad + (h - pad * 2) * (1 - (v - min) / span),
	}));
}

/** Open polyline through the series. */
export function linePath(
	values: number[],
	w: number,
	h: number,
	options: PathOptions = {},
) {
	return scale(values, w, h, options)
		.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
		.join(' ');
}

/** Same series closed to the baseline so it can be filled. */
export function areaPath(
	values: number[],
	w: number,
	h: number,
	options: PathOptions = {},
) {
	const pts = scale(values, w, h, options);
	const first = pts[0];
	const last = pts[pts.length - 1];
	return `${linePath(values, w, h, options)} L${last.x.toFixed(2)} ${h} L${first.x.toFixed(2)} ${h} Z`;
}

/** X position of a series index, for annotations drawn over a chart. */
export function xAt(index: number, count: number, w: number, pad = 1): number {
	const stepX = count > 1 ? (w - pad * 2) / (count - 1) : 0;
	return pad + index * stepX;
}
