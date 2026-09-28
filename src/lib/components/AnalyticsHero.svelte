<script lang="ts">
	import { RANGE_DEFS } from '$lib/analytics/ranges';
	import type { RangeKey } from '$lib/analytics/types';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import { lang, locale, t } from '$lib/i18n';

	interface Props {
		/** Dollar return over the range (numerator). */
		totalReturn: number;
		/** Fractional return (0.12 = 12%) — used for the % badge. */
		totalReturnPct: number;
		/** Whether the number is meaningful (false → muted placeholder). */
		hasReturn: boolean;
		/** Alpha vs benchmark as a fraction, or null when no benchmark. */
		alpha: number | null;
		/** Sparkline values (% return trajectory). Empty/short array = hide. */
		sparkline: number[];
		/** Currently selected range key. */
		range: RangeKey;
		/** Set of selectable range keys (disabled ranges are greyed). */
		enabledRanges: Set<RangeKey>;
		/** Callback when user clicks a range button. */
		onRangeChange: (key: RangeKey) => void;
	}

	let {
		totalReturn,
		totalReturnPct,
		hasReturn,
		alpha,
		sparkline,
		range,
		enabledRanges,
		onRangeChange
	}: Props = $props();

	const currency = (n: number) =>
		n.toLocaleString(locale($lang), { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

	const signedPct = (n: number) => `${n >= 0 ? '+' : ''}${(n * 100).toFixed(2)}%`;

	const isUp = $derived(totalReturn >= 0);
	const accent = $derived(hasReturn ? (isUp ? 'text-emerald-500' : 'text-red-500') : 'text-muted-foreground');

	// Sparkline SVG geometry. We render at viewBox 100×40 and stretch full
	// width via preserveAspectRatio="none". Stroke is clamped to 1px+ so the
	// `none` distortion doesn't make it paper-thin.
	const W = 100;
	const H = 40;
	const sparkPath = $derived.by<{ d: string; fill: string } | null>(() => {
		const vals = sparkline;
		if (!vals || vals.length < 2) return null;
		const min = Math.min(...vals);
		const max = Math.max(...vals);
		const span = max - min || 1;
		const stepX = W / (vals.length - 1);
		const pts = vals.map(
			(v, i) => [i * stepX, H - ((v - min) / span) * (H - 4) - 2] as const
		);
		const line = pts
			.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(2)},${p[1].toFixed(2)}`)
			.join(' ');
		const fill = `${line} L${W},${H} L0,${H} Z`;
		return { d: line, fill };
	});

	const sparkColor = $derived(hasReturn ? (isUp ? 'var(--chart-1)' : 'var(--chart-5)') : 'transparent');
</script>

<div class="relative overflow-hidden rounded-xl border bg-card">
	<!-- Sparkline as background watermark (full-bleed, low opacity) -->
	{#if sparkPath}
		<svg
			class="pointer-events-none absolute inset-0 h-full w-full opacity-[0.18]"
			viewBox="0 0 {W} {H}"
			preserveAspectRatio="none"
			aria-hidden="true"
		>
			<path d={sparkPath.fill} fill={sparkColor} stroke="none" />
			<path
				d={sparkPath.d}
				fill="none"
				stroke={sparkColor}
				stroke-width="1.5"
				vector-effect="non-scaling-stroke"
			/>
		</svg>
	{/if}

	<div class="relative flex flex-col gap-5 p-6 lg:flex-row lg:items-center lg:justify-between">
		<!-- Left: big return number + badges -->
		<div class="flex flex-col gap-2">
			<span class="text-xs font-medium uppercase tracking-wide text-muted-foreground">
				{$t('kpi.totalReturn')}
				<span class="ml-1 normal-case text-muted-foreground/70">
					· {range === 'all' ? $t('kpi.allTime') : range.toUpperCase()}
				</span>
			</span>
			<div class="flex flex-wrap items-baseline gap-3">
				<span class="text-5xl font-bold tabular-nums sm:text-6xl {accent}">
					{hasReturn ? `${isUp ? '+' : '−'}${currency(Math.abs(totalReturn))}` : '—'}
				</span>
				{#if hasReturn}
					<span
						class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold tabular-nums
							{isUp ? 'bg-emerald-500/15 text-emerald-600' : 'bg-red-500/15 text-red-600'}"
					>
						{#if isUp}
							<TrendingUp class="size-3" />
						{:else}
							<TrendingDown class="size-3" />
						{/if}
						{signedPct(totalReturnPct)}
					</span>
				{/if}
			</div>
			{#if alpha !== null}
				<!-- Branch on alpha alone: gating on `hasReturn` too made a
				     flat-but-real period claim "benchmark unavailable" while
				     SPY had loaded fine (0.00% alpha is a valid answer). -->
				<span class="text-xs text-muted-foreground tabular-nums">
					vs SPY:
					<span class="font-medium {alpha >= 0 ? 'text-emerald-500' : 'text-red-500'}">
						{signedPct(alpha)} alpha
					</span>
				</span>
			{:else}
				<span class="text-xs text-muted-foreground/70">vs SPY benchmark unavailable for this range</span>
			{/if}
		</div>

		<!-- Right: range selector (segmented control) -->
		<div class="flex max-w-full overflow-x-auto rounded-lg border bg-muted/40 p-1">
			{#each RANGE_DEFS as r (r.value)}
				<button
					type="button"
					disabled={!enabledRanges.has(r.value)}
					onclick={() => onRangeChange(r.value)}
					class="relative shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors
						{range === r.value
						? 'bg-background text-foreground shadow-sm'
						: 'text-muted-foreground hover:text-foreground'}
						disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:text-muted-foreground"
				>
					{r.label}
				</button>
			{/each}
		</div>
	</div>
</div>
