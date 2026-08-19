<script lang="ts" module>
	/**
	 * BarList — a Svelte port of Tremor's BarList (https://www.tremor.so/docs/visualizations/barlist).
	 * Horizontal ranked bars with a label inside and a value on the right.
	 * Pure HTML/CSS — no layerchart, no chart wrapper. Drop-in for any
	 * `{ name, value }[]` ranking.
	 *
	 * Entrance animation: a single rAF tween drives BOTH the bar widths and
	 * the value counts, staggered per row, so they stay perfectly in sync.
	 * Once it settles, `shown` tracks the live data directly (so e.g. quote
	 * ticks resize bars without replaying the entrance). Honours
	 * prefers-reduced-motion (renders final values instantly).
	 */
	export interface BarItem {
		name: string;
		value: number;
		color?: string;
		href?: string;
		/** Extra fields are allowed (callers may attach their own metadata). */
		[key: string]: unknown;
	}
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { inView } from 'motion';
	import { cn } from '$lib/utils.js';

	let {
		data = [],
		valueFormatter = (v: number) => v.toString(),
		sortOrder = 'descending',
		onSelect,
		showAnimation = true,
		minBarPct = 2,
		class: className = ''
	}: {
		data?: BarItem[];
		valueFormatter?: (v: number) => string;
		sortOrder?: 'descending' | 'ascending' | 'none';
		onSelect?: (item: BarItem) => void;
		showAnimation?: boolean;
		/** Floor for non-zero bar widths so tiny values stay visible (%). */
		minBarPct?: number;
		class?: string;
	} = $props();

	const prefersReduced =
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	const sorted = $derived.by<BarItem[]>(() => {
		if (sortOrder === 'none') return [...data];
		const arr = [...data];
		arr.sort((a, b) => (sortOrder === 'ascending' ? a.value - b.value : b.value - a.value));
		return arr;
	});

	const maxValue = $derived(Math.max(...sorted.map((d) => Math.abs(d.value)), 0));

	// --- Entrance state ---------------------------------------------------
	// `entered` flips true once the list scrolls into view. `settled` flips
	// true when the tween finishes (or immediately under reduced-motion);
	// afterwards `shown` mirrors the live data instead of the tween buffer.
	let entered = $state(false);
	let settled = $state(false);
	let displayed = $state<number[]>([]);

	$effect(() => {
		if (settled) return;
		if (displayed.length !== sorted.length) displayed = sorted.map(() => 0);
	});

	$effect(() => {
		if (!entered) return;
		if (prefersReduced || !showAnimation || sorted.length === 0) {
			settled = true;
			return;
		}
		// Capture targets once so live data updates during the tween don't
		// restart it — the effect only re-runs if `entered` changes.
		const targets = untrack(() => sorted.map((d) => d.value));
		const STAGGER = 60;
		const DURATION = 800;
		const start = performance.now();
		let raf = 0;
		const tick = (now: number) => {
			const elapsed = now - start;
			displayed = targets.map((tv, i) => {
				const localT = Math.max(0, Math.min(1, (elapsed - i * STAGGER) / DURATION));
				const eased = 1 - Math.pow(1 - localT, 3);
				return tv * eased;
			});
			if (elapsed < (targets.length - 1) * STAGGER + DURATION) {
				raf = requestAnimationFrame(tick);
			} else {
				settled = true;
			}
		};
		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	});

	// Live values after settle; tween buffer during entrance.
	const shown = $derived(settled ? sorted.map((d) => d.value) : displayed);

	function barColor(item: BarItem): string {
		return item.color ?? 'var(--chart-1)';
	}

	function widthPct(i: number): number {
		const v = Math.abs(shown[i] ?? 0);
		if (v === 0 || maxValue === 0) return 0;
		return Math.max((v / maxValue) * 100, minBarPct);
	}

	function useEnter(node: HTMLElement): { destroy: () => void } {
		const stop = inView(node, () => {
			entered = true;
		});
		return { destroy() { stop?.(); } };
	}
</script>

{#snippet barRow(item: BarItem, i: number)}
	<div
		class="relative flex h-8 items-center rounded-sm"
		style="width: {widthPct(i)}%; background: {barColor(item)};"
	>
		<div class="absolute left-2 flex max-w-full pr-2">
			{#if item.href}
				<a
					href={item.href}
					target="_blank"
					rel="noreferrer"
					class="truncate whitespace-nowrap rounded-sm text-sm text-foreground hover:underline hover:underline-offset-2"
					onclick={(e) => e.stopPropagation()}
				>
					{item.name}
				</a>
			{:else}
				<span class="truncate whitespace-nowrap text-sm text-foreground">
					{item.name}
				</span>
			{/if}
		</div>
	</div>
{/snippet}

<div class={cn('flex justify-between gap-6', className)} use:useEnter>
	<div class="relative w-full space-y-1.5">
		{#each sorted as item, i (item.name + '_' + i)}
			{#if onSelect}
				<button
					type="button"
					onclick={() => onSelect(item)}
					class="group relative w-full -m-0.5 cursor-pointer rounded-sm text-left transition-colors hover:bg-muted/50"
				>
					{@render barRow(item, i)}
				</button>
			{:else}
				<div class="group relative w-full rounded-sm text-left">
					{@render barRow(item, i)}
				</div>
			{/if}
		{/each}
	</div>
	<div>
		{#each sorted as item, i (item.name + '_' + i)}
			<div class={cn('flex h-8 items-center justify-end', i < sorted.length - 1 && 'mb-1.5')}>
				<span class="truncate whitespace-nowrap text-sm leading-none tabular-nums text-foreground">
					{valueFormatter(shown[i] ?? 0)}
				</span>
			</div>
		{/each}
	</div>
</div>
