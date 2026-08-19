<script lang="ts" module>
	/**
	 * AreaChart — a Svelte port of Tremor's AreaChart (https://www.tremor.so/docs/visualizations/area-chart).
	 * Pure SVG + d3-scale/d3-shape. No layerchart, no `ui/chart` wrapper, no
	 * shared mutable scale — each instance owns its scales, so it sidesteps
	 * the ready-gate / NaN / shared-scale issues that afflict the layerchart
	 * stack. Drop-in for any `{ index, ...categories }` series.
	 *
	 * Features: vertical gradient fill, smooth (curveNatural) line, start/end
	 * x-labels, hover crosshair + HTML tooltip + onValueChange, and a
	 * scroll-triggered entrance (left→right clip wipe + line draw), staggered
	 * per series. Honours prefers-reduced-motion.
	 */
</script>

<script lang="ts">
	import { scaleLinear, scaleUtc, scalePoint } from 'd3-scale';
	import { area, line, curveNatural, curveLinear, curveMonotoneX, curveCatmullRom } from 'd3-shape';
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
		height = 250,
		curve = 'natural',
		startEndOnly = true
	}: {
		data: Datum[];
		index: string;
		categories: string[];
		colors?: string[];
		valueFormatter?: (n: number) => string;
		onValueChange?: (d: Datum | null) => void;
		className?: string;
		height?: number;
		curve?: 'natural' | 'linear' | 'monotone' | 'catmull-rom';
		startEndOnly?: boolean;
	} = $props();

	const DEFAULT_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
	const seriesColors = $derived(
		categories.map((_, i) => colors?.[i] ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length])
	);

	const prefersReduced =
		typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	const PAD = { top: 10, right: 6, bottom: 24, left: 6 };
	let width = $state(600);
	const innerW = $derived(Math.max(0, width - PAD.left - PAD.right));
	const innerH = $derived(Math.max(0, height - PAD.top - PAD.bottom));

	// Drop rows where any category value is non-finite (guard the scales).
	const clean = $derived(
		(data ?? []).filter((d) => categories.every((c) => Number.isFinite(Number(d[c]))))
	);
	const xValues = $derived(clean.map((d) => d[index]));
	const isTime = $derived(xValues.length > 0 && xValues[0] instanceof Date);

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const xScale = $derived.by<((v: any) => number) | null>(() => {
		if (clean.length === 0 || innerW <= 0) return null;
		if (isTime) {
			const s = scaleUtc();
			s.domain([xValues[0] as Date, xValues[xValues.length - 1] as Date]);
			s.range([0, innerW]);
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			return s as any;
		}
		const s = scalePoint();
		s.domain(xValues as string[]);
		s.range([0, innerW]);
		s.padding(0.5);
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		return s as any;
	});

	const yScale = $derived.by<((v: number) => number) | null>(() => {
		if (clean.length === 0 || innerH <= 0) return null;
		let min = Infinity;
		let max = -Infinity;
		for (const d of clean)
			for (const c of categories) {
				const v = Number(d[c]);
				if (Number.isFinite(v)) {
					if (v < min) min = v;
					if (v > max) max = v;
				}
			}
		if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
		// Area baseline at 0 for all-positive data; only pad the top so the
		// curve sits nicely below the upper edge.
		const lo = min >= 0 ? 0 : min;
		const hi = max <= 0 ? 0 : max;
		const span = hi - lo || 1;
		const s = scaleLinear();
		s.domain([lo, hi + span * 0.08]);
		s.range([innerH, 0]);
		return s;
	});

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const yBaseline = $derived(yScale ? (yScale as any).domain()[0] : 0);
	const curveFn = $derived(
		curve === 'linear'
			? curveLinear
			: curve === 'monotone'
				? curveMonotoneX
				: curve === 'catmull-rom'
					? curveCatmullRom
					: curveNatural
	);

	const series = $derived.by(() => {
		if (!xScale || !yScale || clean.length === 0) return [];
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const xs = xScale as any;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const ys = yScale as any;
		return categories.map((c, i) => {
			const areaGen = area<Datum>()
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				.x((d) => xs(d[index] as any))
				.y0(() => ys(yBaseline))
				.y1((d) => ys(Number(d[c])))
				.curve(curveFn);
			const lineGen = line<Datum>()
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				.x((d) => xs(d[index] as any))
				.y((d) => ys(Number(d[c])))
				.curve(curveFn);
			return {
				key: c,
				color: seriesColors[i],
				areaPath: areaGen(clean) ?? '',
				linePath: lineGen(clean) ?? ''
			};
		});
	});

	// --- entrance animation: clip wipe + line draw, staggered per series ---
	// `entered` defaults to true (chart fully visible). The reveal action sets
	// it false only for the brief entrance, then flips it back true on inView
	// — with a hard 1s fallback so the chart can NEVER get stuck clipped if
	// inView/IntersectionObserver misfires (the previous "stays blank" failure).
	let entered = $state(true);
	function reveal(node: HTMLElement): { destroy: () => void } {
		if (prefersReduced) {
			entered = true;
			return { destroy() {} };
		}
		// Start the entrance (chart hidden → will wipe in).
		entered = false;
		let fired = false;
		const mark = () => {
			if (fired) return;
			fired = true;
			entered = true;
		};
		const stop = inView(node, mark);
		// Hard fallback: guarantee visibility even if inView never fires.
		const fallback = setTimeout(mark, 1000);
		return {
			destroy() {
				stop?.();
				clearTimeout(fallback);
			}
		};
	}

	// --- hover: nearest-index crosshair + HTML tooltip ---
	let hoverIdx = $state<number | null>(null);
	function onMove(e: PointerEvent) {
		if (!xScale || clean.length === 0) return;
		const svg = e.currentTarget as SVGElement;
		const rect = svg.getBoundingClientRect();
		const px = e.clientX - rect.left - PAD.left;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const xs = xScale as any;
		let best = 0;
		let bestD = Infinity;
		for (let i = 0; i < clean.length; i++) {
			const d = Math.abs(xs(xValues[i]) - px);
			if (d < bestD) {
				bestD = d;
				best = i;
			}
		}
		hoverIdx = best;
		onValueChange?.(clean[best] ?? null);
	}
	function clearHover() {
		hoverIdx = null;
		onValueChange?.(null);
	}
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const hoverX = $derived(hoverIdx !== null && xScale ? (xScale as any)(xValues[hoverIdx]) : null);

	function fmtLabel(v: unknown): string {
		if (v instanceof Date) return v.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
		return String(v);
	}
	const xLabels = $derived.by<{ x: number; text: string; anchor: 'start' | 'middle' | 'end' }[]>(() => {
		if (clean.length === 0 || !xScale) return [];
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const xs = xScale as any;
		if (startEndOnly || clean.length <= 2) {
			return [
				{ x: 0, text: fmtLabel(xValues[0]), anchor: 'start' as const },
				{ x: innerW, text: fmtLabel(xValues[xValues.length - 1]), anchor: 'end' as const }
			];
		}
		const n = clean.length;
		const ticks = [0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1];
		return [...new Set(ticks)].map((i) => ({
			x: xs(xValues[i]),
			text: fmtLabel(xValues[i]),
			anchor: (i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle') as 'start' | 'middle' | 'end'
		}));
	});

	// --- responsive width via ResizeObserver (bind:clientWidth was flaky) ---
	function measure(node: HTMLElement): { destroy: () => void } {
		const update = () => {
			width = node.clientWidth || 600;
		};
		update();
		// Re-check next frame in case the card hadn't settled to its final
		// width at mount (a 0 reading here would blank the chart).
		requestAnimationFrame(update);
		const ro = new ResizeObserver(update);
		ro.observe(node);
		return { destroy: () => ro.disconnect() };
	}

	const uid = Math.random().toString(36).slice(2, 9);
	const tooltipOnRight = $derived((hoverX ?? 0) > innerW * 0.6);
</script>

<div class={cn('relative w-full', className)} use:measure use:reveal style="height:{height}px">
	{#if clean.length < 2 || !xScale || !yScale}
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
			aria-label="Area chart"
		>
			<g transform="translate({PAD.left},{PAD.top})">
				<defs>
					{#each series as s, i (s.key)}
						<linearGradient id="ac-grad-{uid}-{i}" x1="0" y1="0" x2="0" y2="1">
							<stop offset="0%" stop-color={s.color} stop-opacity="0.42" />
							<stop offset="100%" stop-color={s.color} stop-opacity="0.02" />
						</linearGradient>
					{/each}
				</defs>

				{#each series as s, i (s.key)}
					<g style="clip-path: inset(0 {entered ? 0 : 100}% 0 0); transition: clip-path 1.1s cubic-bezier(0.22, 1, 0.36, 1) {i * 0.12}s;">
						<path d={s.areaPath} fill="url(#ac-grad-{uid}-{i})" />
						<path
							d={s.linePath}
							fill="none"
							stroke={s.color}
							stroke-width="2"
							stroke-linejoin="round"
							stroke-linecap="round"
							pathLength={1}
							style="stroke-dasharray: 1; stroke-dashoffset: {entered ? 0 : 1}; transition: stroke-dashoffset 1.1s cubic-bezier(0.22, 1, 0.36, 1) {i * 0.12}s;"
						/>
					</g>
				{/each}

				{#if hoverX !== null}
					<line x1={hoverX} y1={0} x2={hoverX} y2={innerH} stroke="var(--border)" stroke-width="1" />
				{/if}

				{#each xLabels as l (l.text + l.x)}
					<text x={l.x} y={innerH + 16} text-anchor={l.anchor} class="fill-muted-foreground" font-size="11">
						{l.text}
					</text>
				{/each}
			</g>
		</svg>

		{#if hoverIdx !== null}
			<div
				class="pointer-events-none absolute top-2 z-10 min-w-[8rem] rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl"
				style="left:{PAD.left + (hoverX ?? 0)}px; transform: translateX({tooltipOnRight ? '-100%' : '0'});"
			>
				<div class="mb-1 font-medium">{fmtLabel(xValues[hoverIdx])}</div>
				{#each series as s, i (s.key)}
					<div class="flex items-center justify-between gap-3">
						<span class="flex items-center gap-1.5 text-muted-foreground">
							<span class="size-2 rounded-[2px]" style="background:{s.color}"></span>
							{s.key}
						</span>
						<span class="font-mono font-medium tabular-nums">
							{valueFormatter(Number(clean[hoverIdx]?.[s.key]))}
						</span>
					</div>
				{/each}
			</div>
		{/if}
	{/if}
</div>
