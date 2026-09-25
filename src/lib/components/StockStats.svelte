<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { historyQueryOptions } from '$lib/queries/history';
	import { useQuotes } from '$lib/queries/portfolio.svelte';
	import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { lang } from '$lib/i18n';
	import { formatCurrency } from '$lib/i18n/format';
	import { useFxRates, useDisplayCurrency, convertUsd } from '$lib/fx/fx.svelte';

	let {
		symbol,
		/** 1y daily candles, when the page already owns the query (same key). */
		candles1y = []
	}: {
		symbol: string;
		candles1y?: { date: string; open: number; high: number; low: number; close: number; volume: number }[];
	} = $props();

	// Quote (open/prev close/day high+low) via the shared batch-quotes poll.
	const quotesQuery = useQuotes(() => [symbol]);
	const quote = $derived(quotesQuery.data?.[symbol.toUpperCase()] ?? null);

	// 1y daily history — independent of the chart's range selection so the
	// 52-week stats never swap out when the user views 5d. Shares the TanStack
	// key with the page query when the chart range IS 1y (one fetch).
	const historyQuery = createQuery(() => historyQueryOptions(symbol, '1y'));
	const candles = $derived(candles1y.length > 0 ? candles1y : (historyQuery.data ?? []));

	// Display-currency conversion (identity when USD or rates unavailable).
	const fxQuery = useFxRates();
	const { currency } = useDisplayCurrency();

	const stats = $derived.by(() => {
		if (candles.length === 0) return null;
		let high52 = -Infinity;
		let low52 = Infinity;
		for (const c of candles) {
			if (c.high > high52) high52 = c.high;
			if (c.low < low52) low52 = c.low;
		}
		const last = candles[candles.length - 1];
		return { high52, low52, volume: last.volume, prevCloseCandle: candles.length > 1 ? candles[candles.length - 2].close : null };
	});

	const fmtCurrency = (n: number | null | undefined): string =>
		n == null || !Number.isFinite(n)
			? '—'
			: formatCurrency(convertUsd(n, currency, fxQuery.data), $lang, { maximumFractionDigits: 2 }, currency);
	const fmtCompact = (n: number | null | undefined): string =>
		n == null || !Number.isFinite(n)
			? '—'
			: n.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 });

	const loading = $derived(quotesQuery.isPending && historyQuery.isPending);
</script>

<Card>
	<CardHeader>
		<CardTitle>Key Statistics</CardTitle>
		<CardDescription>{symbol.toUpperCase()} session &amp; 52-week snapshot</CardDescription>
	</CardHeader>
	<CardContent>
		{#if loading && !stats}
			<Skeleton class="h-[88px] w-full" />
		{:else}
			<dl class="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
				<div>
					<dt class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Open</dt>
					<dd class="mt-1 text-sm font-semibold tabular-nums">{fmtCurrency(quote?.open)}</dd>
				</div>
				<div>
					<dt class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Prev Close</dt>
					<dd class="mt-1 text-sm font-semibold tabular-nums">
						{fmtCurrency(quote?.previousClose ?? stats?.prevCloseCandle)}
					</dd>
				</div>
				<div>
					<dt class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Day High</dt>
					<dd class="mt-1 text-sm font-semibold tabular-nums">{fmtCurrency(quote?.high)}</dd>
				</div>
				<div>
					<dt class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Day Low</dt>
					<dd class="mt-1 text-sm font-semibold tabular-nums">{fmtCurrency(quote?.low)}</dd>
				</div>
				<div>
					<dt class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Volume</dt>
					<dd class="mt-1 text-sm font-semibold tabular-nums">{fmtCompact(stats?.volume)}</dd>
				</div>
				<div>
					<dt class="text-xs font-medium uppercase tracking-wide text-muted-foreground">52W Range</dt>
					<dd class="mt-1 text-sm font-semibold tabular-nums">
						{stats ? `${fmtCurrency(stats.low52)} – ${fmtCurrency(stats.high52)}` : '—'}
					</dd>
				</div>
			</dl>
		{/if}
	</CardContent>
</Card>
