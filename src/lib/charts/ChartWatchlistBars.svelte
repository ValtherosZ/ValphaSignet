<script lang="ts">
	import BarList from '$lib/components/BarList.svelte';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { Button } from '$lib/components/ui/button';
	import { t } from '$lib/i18n';
	import type { Quote } from '$lib/queries/portfolio.svelte';

	type QuotesMap = Record<string, Quote>;

	let {
		symbols = [],
		quotes = {},
		loading = false,
		limit = 12
	}: {
		symbols?: string[];
		quotes?: QuotesMap;
		loading?: boolean;
		limit?: number;
	} = $props();

	// Daily % change per watchlist symbol, sourced from the same live quotes
	// the watchlist page renders. Modern minimal diverging palette: muted
	// emerald (gain) vs muted coral (loss), desaturated so the pair reads
	// calm/sophisticated and +/- stays instantly legible via colour + sign.
	const GAIN = 'oklch(0.70 0.14 162)';
	const LOSS = 'oklch(0.66 0.17 27)';

	const sortedBars = $derived.by<{ name: string; value: number; color: string }[]>(() => {
		const out: { name: string; value: number; color: string }[] = [];
		for (const sym of symbols) {
			const q = quotes[sym];
			if (!q || q.changePercent === undefined || q.changePercent === null || Number.isNaN(q.changePercent)) continue;
			const change = q.changePercent;
			out.push({ name: sym, value: change, color: change >= 0 ? GAIN : LOSS });
		}
		// Biggest gainers on top, biggest losers toward the bottom.
		out.sort((a, b) => b.value - a.value);
		return out;
	});

	// Display rows are capped, but the HEADER STATS below describe the FULL
	// tracked set — computing them after the slice made "Avg" and ▲/▼ counts
	// describe only the top-12 (losers undercounted, average biased up).
	const barData = $derived(sortedBars.slice(0, limit));
	const trackedCount = $derived(symbols.length);
	const withQuoteCount = $derived(sortedBars.length);
	const gainers = $derived(sortedBars.filter((p) => p.value >= 0).length);
	const losers = $derived(withQuoteCount - gainers);
	const topGainer = $derived(sortedBars.length > 0 ? sortedBars[0] : null);
	const topIsGain = $derived(topGainer !== null && topGainer.value >= 0);
	const avgChange = $derived(
		sortedBars.length === 0 ? null : sortedBars.reduce((s, p) => s + p.value, 0) / sortedBars.length
	);
	const isFlat = $derived(sortedBars.length > 0 && sortedBars.every((p) => p.value === sortedBars[0].value));

	const fmt = (v: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
	function signed(n: number | null): string {
		return n === null ? '—' : fmt(n);
	}
</script>

<Card class="py-4 sm:py-0">
	<CardHeader class="flex flex-col items-stretch border-b p-0! sm:flex-row">
		<div class="flex flex-1 flex-col justify-center gap-1 px-6 pb-3 sm:pb-0">
			<CardTitle>{$t('page.analytics.movers')}</CardTitle>
			<CardDescription>{$t('page.analytics.moversDesc')}</CardDescription>
		</div>
		<div class="flex">
			<div class="flex flex-1 flex-col justify-center gap-1 border-t border-l px-6 py-4 sm:border-t-0 sm:border-l sm:px-8 sm:py-6">
				<span class="text-xs text-muted-foreground">{$t('page.analytics.topGainer')}</span>
				<span class="text-lg font-bold leading-none tabular-nums sm:text-2xl {topIsGain ? 'text-emerald-500' : 'text-red-500'}">
					{topGainer ? topGainer.name : '—'}
				</span>
				<!-- Colored by SIGN: on an all-red day the "top gainer" is the
				     least-negative loser and must not render emerald. -->
				<span class="text-xs tabular-nums {topIsGain ? 'text-emerald-500' : 'text-red-500'}">{topGainer ? signed(topGainer.value) : ''}</span>
			</div>
			<div class="flex flex-1 flex-col justify-center gap-1 border-t border-l px-6 py-4 sm:border-t-0 sm:border-l sm:px-8 sm:py-6">
				<span class="text-xs text-muted-foreground">{$t('page.analytics.avg')}</span>
				<span class="text-lg font-bold leading-none tabular-nums sm:text-2xl {avgChange === null ? '' : avgChange >= 0 ? 'text-emerald-500' : 'text-red-500'}">
					{signed(avgChange)}
				</span>
				<span class="text-xs text-muted-foreground tabular-nums">{gainers}▲ / {losers}▼</span>
			</div>
		</div>
	</CardHeader>
	<CardContent class="px-2 pt-4 sm:px-6 sm:pt-6">
		{#if loading}
			<Skeleton class="aspect-auto h-[280px] w-full" />
	{:else if barData.length < 1 || isFlat}
		<div class="flex h-[280px] flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
			<p>
				{trackedCount === 0
					? $t('page.analytics.moversEmptyTracked')
					: $t('page.analytics.moversEmptyQuotes')}
			</p>
			<Button variant="outline" size="sm" href="/watchlist">{$t('page.analytics.goToWatchlist')}</Button>
		</div>
	{:else}
		<BarList data={barData} valueFormatter={fmt} />

		<div class="mt-4 flex flex-wrap items-center gap-4">
			<div class="flex items-center gap-2 text-xs">
				<span class="size-2.5 rounded-[2px]" style="background: {GAIN}"></span>
				<span class="text-muted-foreground">{$t('page.analytics.gainer')}</span>
			</div>
			<div class="flex items-center gap-2 text-xs">
				<span class="size-2.5 rounded-[2px]" style="background: {LOSS}"></span>
				<span class="text-muted-foreground">{$t('page.analytics.loser')}</span>
			</div>
		</div>
	{/if}
	</CardContent>
</Card>
