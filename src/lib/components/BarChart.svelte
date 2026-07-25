<script lang="ts" module>
	/**
	 * BarChart — a Svelte port of Tremor's BarChart (https://www.tremor.so/docs/visualizations/bar-chart).
	 * Pure SVG + d3-scale. No layerchart, no `ui/chart` wrapper, no shared
	 * mutable scale — each instance owns its scales. Multi-series categories
	 * render as grouped bars per index tick.
	 *
	 * Features: rounded-top bars, hover band highlight + HTML tooltip +
	 * onValueChange, scroll-triggered entrance (bars grow from baseline,
	 * staggered), prefers-reduced-motion aware, with a 1s hard fallback so the
	 * chart can never get stuck blank.
	 */
</script>

<script lang="ts">
	import { scaleBand, scaleLinear } from 'd3-scale';
	import { inView } from 'motion';
	import { cn } from '$lib/utils.js';

	type Datum = Record<string, unknown>;

	let {
		data,
		index,
		categories,
		colors,
		valueFormatter = (n: number) => n.toString(),
		onValueChange,
		className = '',
		height = 250
	}: {
		data: Datum[];
		index: string;
		categories: string[];
		colors?: string[];
		valueFormatter?: (n: number) => string;
		onValueChange?: (d: Datum | null) => void;
		className?: string;
		height?: number;
	} = $props();

	const DEFAULT_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
	const seriesColors = $derived(
		categories.map((_, i) => colors?.[i] ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length])
	);
	const prefersReduced =
		typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	const PAD = { top: 10, right: 6, bottom: 24, left: 6 };
	const uid = Math.random().toString(36).slice(2, 9);
	let width = $state(600);
	const innerW = $derived(Math.max(0, width - PAD.left - PAD.right));
	const innerH = $derived(Math.max(0, height - PAD.top - PAD.bottom));

	const clean = $derived(
		(data ?? []).filter((d) => categories.every((c) => Number.isFinite(Number(d[c]))))
	);

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const xScale = $derived.by<any>(() => {
		if (clean.length === 0 || innerW <= 0) return null;
		const s = scaleBand<string>();
		s.domain(clean.map((d) => String(d[index])));
		s.range([0, innerW]);
		s.padding(0.45);
		return s;
	});
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const xGroup = $derived.by<any>(() => {
		if (categories.length <= 1 || !xScale) return null;
		const s = scaleBand<string>();
		s.domain(categories.map(String));
		s.range([0, xScale.bandwidth()]);
		s.padding(0.1);
		return s;
	});
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const yScale = $derived.by<any>(() => {
		if (clean.length === 0 || innerH <= 0) return null;
		let max = -Infinity;
		let min = Infinity;
		for (const d of clean)
			for (const c of categories) {
				const v = Number(d[c]);
				if (Number.isFinite(v)) {
					if (v > max) max = v;
					if (v < min) min = v;
				}
			}
		if (!Number.isFinite(max)) return null;
		const lo = min >= 0 ? 0 : min;
		const hi = max <= 0 ? 0 : max;
		const span = hi - lo || 1;
		const s = scaleLinear();
		s.domain([lo, hi + span * 0.1]);
		s.range([innerH, 0]);
		return s;
	});
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const yBaseline = $derived(yScale ? (yScale as any).domain()[0] : 0);

	interface Bar {
		x: number;
		y: number;
		w: number;
		h: number;
		color: string;
		value: number;
		key: string;
		di: number;
		ci: number;
	}
	const bars = $derived.by<Bar[]>(() => {
		if (!xScale || !yScale || clean.length === 0) return [];
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const xs = xScale as any;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const ys = yScale as any;
		const out: Bar[] = [];
		clean.forEach((d, di) => {
			const bandX = xs(String(d[index]));
			categories.forEach((c, ci) => {
				const v = Number(d[c]);
				// Cap bar width so charts with few bars don't render chunky
				// blocks; recenter within the slot so the hover band still aligns.
				const MAX_BAR_W = 40;
				const slotW = xGroup ? xGroup.bandwidth() : xs.bandwidth();
				const barW = Math.min(slotW, MAX_BAR_W);
				const baseX = bandX + (xGroup ? xGroup(String(c)) : 0);
				const barX = baseX + (slotW - barW) / 2;
				const yv = ys(v);
				const yb = ys(yBaseline);
				out.push({
					x: barX,
					y: Math.min(yv, yb),
					w: barW,
					h: Math.max(0, Math.abs(yb - yv)),
					color: seriesColors[ci],
					value: v,
					key: `${di}-${c}`,
					di,
					ci
				});
			});
		});
		return out;
	});

	// --- entrance: bars grow from baseline, staggered, with a hard fallback ---
	let entered = $state(true);
	function reveal(node: HTMLElement): { destroy: () => void } {
		if (prefersReduced) {
			entered = true;
			return { destroy() {} };
		}
		entered = false;
		let fired = false;
		const mark = () => {
			if (fired) return;
			fired = true;
			entered = true;
		};
		const stop = inView(node, mark);
		const fallback = setTimeout(mark, 1000);
		return {
			destroy() {
				stop?.();
				clearTimeout(fallback);
			}
		};
	}
	function barDelay(di: number, ci: number): number {
		return di * 0.04 + ci * 0.08;
	}

	// --- hover ---
	let hoverDi = $state<number | null>(null);
	function onMove(e: PointerEvent) {
		if (!xScale || clean.length === 0) return;
		const svg = e.currentTarget as SVGElement;
		const rect = svg.getBoundingClientRect();
		const px = e.clientX - rect.left - PAD.left;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const xs = xScale as any;
		let best = 0;
		let bestD = Infinity;
		clean.forEach((d, di) => {
			const cx = xs(String(d[index])) + xs.bandwidth() / 2;
			const dd = Math.abs(cx - px);
			if (dd < bestD) {
				bestD = dd;
				best = di;
			}
		});
		hoverDi = best;
		onValueChange?.(clean[best] ?? null);
	}
	function clearHover() {
		hoverDi = null;
		onValueChange?.(null);
	}

	function fmtLabel(v: unknown): string {
		if (v instanceof Date) return v.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
		return String(v);
	}
	const xLabels = $derived.by<{ x: number; text: string }[]>(() => {
		if (clean.length === 0 || !xScale) return [];
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const xs = xScale as any;
		if (clean.length <= 8) {
			return clean.map((d) => ({
				x: xs(String(d[index])) + xs.bandwidth() / 2,
				text: fmtLabel(d[index])
			}));
		}
		const n = clean.length;
		return [0, Math.floor(n / 2), n - 1].map((i) => ({
			x: xs(String(clean[i][index])) + xs.bandwidth() / 2,
			text: fmtLabel(clean[i][index])
		}));
	});

	function measure(node: HTMLElement): { destroy: () => void } {
		const update = () => {
			width = node.clientWidth || 600;
		};
		update();
		requestAnimationFrame(update);
		const ro = new ResizeObserver(update);
		ro.observe(node);
		return { destroy: () => ro.disconnect() };
	}

	const hoverBandX = $derived(
		hoverDi !== null && xScale
			? // eslint-disable-next-line @typescript-eslint/no-explicit-any
				(xScale as any)(String(clean[hoverDi]?.[index])) + (xScale as any).bandwidth() / 2
			: null
	);
</script>

<div class={cn('relative w-full', className)} use:measure use:reveal style="height:{height}px">
	{#if clean.length === 0 || !xScale || !yScale}
		<div class="flex h-full items-center justify-center text-center text-sm text-muted-foreground">
			Not enough data to chart.
		</div>
	{:else}
		<svg
			width={width}
			{height}
			onpointermove={onMove}
			onpointerleave={clearHover}
			class="overflow-visible"
			role="img"
			aria-label="Bar chart"
		>
			<g transform="translate({PAD.left},{PAD.top})">
				<defs>
					{#each categories as c, i (c)}
						{@const color = seriesColors[i]}
						<linearGradient id="bar-grad-{uid}-{i}" x1="0" y1="0" x2="0" y2="1">
							<stop offset="0%" stop-color={color} stop-opacity="1" />
							<stop offset="100%" stop-color={color} stop-opacity="0.75" />
						</linearGradient>
					{/each}
				</defs>
				{#if hoverDi !== null}
					<rect
						// eslint-disable-next-line @typescript-eslint/no-explicit-any
						x={(xScale as any)(String(clean[hoverDi][index]))}
						y="0"
						// eslint-disable-next-line @typescript-eslint/no-explicit-any
						width={(xScale as any).bandwidth()}
						height={innerH}
						fill="var(--muted)"
						opacity="0.45"
					/>
				{/if}

				{#each bars as b (b.key)}
					<rect
						x={b.x}
						// eslint-disable-next-line @typescript-eslint/no-explicit-any
						y={entered ? b.y : (yScale as any)(yBaseline)}
						width={b.w}
						height={entered ? b.h : 0}
						rx="2"
						fill="url(#bar-grad-{uid}-{b.ci})"
						style="transition: y 0.7s cubic-bezier(0.22, 1, 0.36, 1) {barDelay(b.di, b.ci)}s, height 0.7s cubic-bezier(0.22, 1, 0.36, 1) {barDelay(b.di, b.ci)}s;"
					/>
				{/each}

				{#each xLabels as l (l.text + '_' + l.x)}
					<text x={l.x} y={innerH + 16} text-anchor="middle" class="fill-muted-foreground" font-size="11">
						{l.text}
					</text>
				{/each}
			</g>
		</svg>

		{#if hoverDi !== null}
			<div
				class="pointer-events-none absolute top-2 z-10 min-w-[8rem] -translate-x-1/2 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl"
				style="left:{PAD.left + (hoverBandX ?? 0)}px;"
			>
				<div class="mb-1 font-medium">{fmtLabel(clean[hoverDi]?.[index])}</div>
				{#each categories as c, i (c)}
					<div class="flex items-center justify-between gap-3">
						<span class="flex items-center gap-1.5 text-muted-foreground">
							<span class="size-2 rounded-[2px]" style="background:{seriesColors[i]}"></span>
							{c}
						</span>
						<span class="font-mono font-medium tabular-nums">
							{valueFormatter(Number(clean[hoverDi]?.[c]))}
						</span>
					</div>
				{/each}
			</div>
		{/if}
	{/if}
</div>
