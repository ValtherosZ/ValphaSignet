<script lang="ts">
	import Sparkline from '$lib/components/Sparkline.svelte';
	import { countUp } from '$lib/actions/count-up';

	interface KpiCard {
		/** Stable key for {#each}. */
		key: string;
		label: string;
		/** Main display value (already formatted). Use '—' when N/A. */
		value: string;
		/** Sparkline values; empty/short array hides the chart. */
		sparkline: number[];
		/**
		 * Direction of the latest change vs the start of the sparkline.
		 * 'up' = green dot, 'down' = red dot, 'flat' = muted, 'muted' = no
		 * decoration at all (used when there's no meaningful trend).
		 */
		trend: 'up' | 'down' | 'flat' | 'muted';
		/** Sub-line under the number (small context, e.g. "Annualized"). */
		hint?: string;
		/** Override color of the main value (default = foreground). */
		valueClass?: string;
		/** When set with `format`, the value counts up on load via the countUp action. */
		numeric?: number | null;
		format?: (v: number) => string;
	}

	let { cards }: { cards: KpiCard[] } = $props();

	function trendClass(t: KpiCard['trend']): string {
		switch (t) {
			case 'up':
				return 'bg-emerald-500';
			case 'down':
				return 'bg-red-500';
			case 'flat':
				return 'bg-muted-foreground';
			default:
				return '';
		}
	}
</script>

<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
	{#each cards as c, i (c.key)}
		{@const spanClass = i === cards.length - 1 && cards.length % 2 === 1 ? 'col-span-2 sm:col-span-1' : ''}
		<div
			class="group relative flex flex-col justify-between rounded-lg border bg-card p-3 transition-colors hover:bg-accent/30 {spanClass}"
		>
			<div class="flex items-center justify-between gap-2">
				<span class="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
					{c.label}
				</span>
				{#if c.trend !== 'muted'}
					<span class="size-1.5 rounded-full {trendClass(c.trend)}" aria-hidden="true"></span>
				{/if}
			</div>

			<span class="mt-1 text-xl font-bold tabular-nums sm:text-2xl {c.valueClass ?? ''}">
				{#if c.numeric != null && c.format}
					<!-- svelte-ignore a11y_static_events_interactions -->
					<span
						use:countUp={{ value: c.numeric, format: c.format, duration: 0.9 }}
					>{c.value}</span>
				{:else}
					{c.value}
				{/if}
			</span>

			{#if c.hint}
				<span class="text-[10px] text-muted-foreground tabular-nums">{c.hint}</span>
			{/if}

			<!-- Sparkline sits at the bottom; muted height keeps the card compact. -->
			<div class="mt-2 h-6 w-full">
				{#if c.sparkline.length >= 2}
					<Sparkline values={c.sparkline} width={160} height={24} className="h-6 w-full" />
				{/if}
			</div>
		</div>
	{/each}
</div>
