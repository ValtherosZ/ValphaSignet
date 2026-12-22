<script lang="ts">
	import { useHydrate } from '@tanstack/svelte-query';
	import { untrack } from 'svelte';
	import { browser } from '$app/environment';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import { Badge } from '$lib/components/ui/badge';
	import ShimmerPreload from '$lib/components/ShimmerPreload.svelte';
	import ResetDataDialog from '$lib/components/ResetDataDialog.svelte';
	import AnalyticsHero from '$lib/components/AnalyticsHero.svelte';
	import AnalyticsKpiStrip from '$lib/components/AnalyticsKpiStrip.svelte';
	import TradesTable from '$lib/components/TradesTable.svelte';
	import ChartAnalyticsEquity from '$lib/charts/ChartAnalyticsEquity.svelte';
	import ChartReviewGrowth from '$lib/charts/ChartReviewGrowth.svelte';
	import ChartAnalyticsDrawdown from '$lib/charts/ChartAnalyticsDrawdown.svelte';
	import ChartWatchlistBars from '$lib/charts/ChartWatchlistBars.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useAnalytics, computeScopedMetrics } from '$lib/queries/analytics.svelte';
	import { useWatchlist } from '$lib/queries/watchlist.svelte';
	import { useQuotes } from '$lib/queries/portfolio.svelte';
	import { availableRanges, sliceSeries, rangeStart } from '$lib/analytics/ranges';
	import type { RangeKey } from '$lib/analytics/types';
	import { computeAdjustedSeries } from '$lib/analytics/metrics';
	import {
		equityToReturnSparkline,
		rollingSharpe,
		drawdownSparkline,
		cumulativeWinRate,
		cumulativeProfitFactor,
		rollingCagr,
		tail
	} from '$lib/analytics/sparklines';
	import MoreVertical from '@lucide/svelte/icons/more-vertical';
	import FileDown from '@lucide/svelte/icons/file-down';
	import { toast } from 'svelte-sonner';
	import { lang, locale, t } from '$lib/i18n';
	import { exportPdfTable, type PdfColumn } from '$lib/export/pdf';

	let { data } = $props();
	untrack(() => useHydrate(data.queryClientState));

	// The three layerchart panels (equity, drawdown, movers) measure DOM
	// geometry — render them client-side only; SSR paints skeletons below.
	// Everything else (KPIs, sparklines, tables) server-renders. `browser`
	// (not onMount) so charts render in the FIRST hydration pass when data is
	// cached — an onMount tick meant every SPA nav flashed a skeleton.
	let chartMounted = $state(browser);
	const auth = useAuth();
	const a = useAnalytics();
	const watchlist = useWatchlist();
	// "Stocks you track": watchlist symbols if any, else fall back to the
	// symbols you've actually traded. Guarantees the movers bar chart always
	// has something to show rather than a bare placeholder for users who
	// haven't populated their watchlist yet.
	// BOUNDED at 50 (most-recent distinct trades): the fallback used to take
	// ALL distinct symbols from up to 500 closed trades — the shared quotes
	// union then exceeded the gateway's MAX_SYMBOLS=50 and every batch 400'd
	// ("3 requests then fail" + circuit breaker banner).
	const watchSymbols = $derived.by(() => {
		const wl = (watchlist.data ?? []).map((r) => r.symbol);
		if (wl.length > 0) return wl.slice(0, 50);
		// closedTrades are newest-first — keep the freshest symbols.
		const seen = new Set<string>();
		const recent: string[] = [];
		for (const t of a.closedTrades) {
			const s = t.symbol;
			if (seen.has(s)) continue;
			seen.add(s);
			recent.push(s);
			if (recent.length >= 50) break;
		}
		return recent;
	});
	const watchQuotes = useQuotes(() => watchSymbols);

	let range = $state<RangeKey>('all');

	const enabledRanges = $derived(availableRanges(a.equitySeries));

	// Clamp selection to a range that actually has data when the user switches
	// accounts / the series reloads. Falls back to "all" if nothing fits.
	const effectiveRange = $derived<RangeKey>(
		enabledRanges.has(range) ? range : enabledRanges.has('all') ? 'all' : [...enabledRanges][0] ?? 'all'
	);

	const equitySlice = $derived(sliceSeries(a.equitySeries, effectiveRange));
	// Chart projections: a flat {date, value} series each. `equityChartSlice`
	// is the RAW capital view (deposits + realized P&L) used by the absolute
	// equity chart; `growthIndexSlice` is the CASH-FLOW-ADJUSTED index —
	// feeding the raw series to "Growth of 100" made mid-range deposits read
	// as gains and withdrawals as drawdowns (contradicting the hero's
	// adjusted return on the same screen).
	const equityChartSlice = $derived(
		equitySlice.map((p) => ({ date: p.date, value: p.deposits + p.realizedPnl }))
	);
	const growthIndexSlice = $derived.by(() => {
		const { index } = computeAdjustedSeries(equitySlice);
		return equitySlice.map((p, i) => ({ date: p.date, value: index[i] ?? 1 }));
	});
	const benchmarkSlice = $derived(
		a.benchmarkSeries ? sliceSeries(a.benchmarkSeries, effectiveRange) : null
	);

	const scoped = $derived(
		computeScopedMetrics(equitySlice, a.closedTrades, a.benchmarkSeries ? benchmarkSlice : null, effectiveRange)
	);

	// Range-filtered closed trades (mirrors the filter inside computeScopedMetrics
	// so per-trade sparklines — cumulativeWinRate, cumulativeProfitFactor — see
	// the same set the trade-stats KPIs were computed from).
	// ANTI-BASELINE-LEAK: `equitySlice[0]` may be the PRE-CUTOFF baseline point
	// sliceSeries prepends as a value anchor (the day BEFORE the range starts) —
	// filtering from its date counted that day's trades toward Win Rate while
	// their P&L was excluded from Total Return. Cut from the real range start.
	const scopedTrades = $derived.by(() => {
		if (equitySlice.length === 0) return [];
		const start = rangeStart(effectiveRange);
		const cutoff = start ?? equitySlice[0].date.getTime();
		return a.closedTrades.filter((t) => {
			const ts = new Date(t.closed_at).getTime();
			return !Number.isNaN(ts) && ts >= cutoff;
		});
	});

	// Distinguish "no data yet" from a genuine zero. A flat $0 return with no
	// closed trades means the user hasn't started trading — show muted
	// placeholders instead of a wall of misleading zeros.
	const hasTrades = $derived(scoped.tradeStats.totalTrades > 0);
	const hasReturn = $derived(Math.abs(scoped.totalReturnPct) > 0.0001);

	const currency = (n: number) =>
		n.toLocaleString(locale($lang), { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

	const signedPct = (n: number | null) =>
		n === null ? '—' : `${n >= 0 ? '+' : ''}${(n * 100).toFixed(2)}%`;

	const pct = (n: number | null, digits = 2) =>
		n === null ? '—' : `${(n * 100).toFixed(digits)}%`;

	const ratio = (n: number | null, digits = 2) =>
		n === null ? '—' : (Number.isFinite(n) ? n.toFixed(digits) : '∞');

	const colorFor = (n: number | null | undefined) =>
		n === null || n === undefined ? '' : n >= 0 ? 'text-emerald-500' : 'text-red-500';

	const rangeLabel = $derived(effectiveRange === 'all' ? $t('page.analytics.allTime') : effectiveRange.toUpperCase());

	// Honest trade count when the 500-trade window caps the digest.
	const tradeCountLabel = $derived(
		scopedTrades.length < a.totalTrades
			? `${scopedTrades.length} of ${a.totalTrades}`
			: `${scopedTrades.length}`
	);

	// --- Sparkline derivations (per KPI) --------------------------------------
	// Hero: cumulative return % trajectory across the slice. Tailed to the
	// last 60 points — "all" spans years (1000+ segments of SVG watermark
	// for no visual gain at that size; every KPI sparkline tails to 30).
	const heroSparkline = $derived(tail(equityToReturnSparkline(equitySlice), 60));

	// KPI strip values + sparklines.
	const sharpeSpark = $derived(tail(rollingSharpe(scoped.dailyReturns, 30, scoped.periodsPerYear)));
	const winRateSpark = $derived(tail(cumulativeWinRate(scopedTrades)));
	const ddSpark = $derived(tail(drawdownSparkline(scoped.maxDrawdown.series)));
	const cagrSparkRaw = $derived(rollingCagr(equitySlice));
	const cagrSpark = $derived(tail(cagrSparkRaw.filter((v): v is number => v !== null)));
	const pfSpark = $derived(tail(cumulativeProfitFactor(scopedTrades)));

	let resetOpen = $state(false);

	async function exportAnalyticsPdf(): Promise<void> {
		// jspdf is a dynamic import — a chunk-load failure (stale tab after a
		// deploy) rejected unhandled with zero user feedback.
		try {
			const pdfColumns: PdfColumn<{ date: string; value: number }>[] = [
				{ header: 'Date', value: (p) => p.date, align: 'left' },
				{ header: 'Equity Value', value: (p) => currency(p.value), align: 'right' }
			];
			const equityRows = equityChartSlice.map((p) => ({
				date: p.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
				value: p.value
			}));
			await exportPdfTable({
				title: 'Analytics Report',
				subtitle: `${rangeLabel} · ${tradeCountLabel} closed trade${scopedTrades.length === 1 ? '' : 's'}`,
				columns: pdfColumns,
				rows: equityRows,
				summary: [
					{ label: $t('kpi.totalReturn'), value: signedPct(scoped.totalReturnPct), isPositive: scoped.totalReturnPct >= 0 },
					{ label: $t('kpi.sharpe'), value: ratio(scoped.sharpe) },
					{ label: $t('kpi.cagr'), value: pct(scoped.cagr) },
					{ label: $t('kpi.maxDrawdown'), value: pct(scoped.maxDrawdown.maxDrawdown) },
					{ label: $t('kpi.winRate'), value: hasTrades ? pct(scoped.tradeStats.winRate, 1) : '—' }
				],
				filename: `valphasignet-analytics-${new Date().toISOString().slice(0, 10)}.pdf`
			});
		} catch (e) {
			console.error('[analytics] PDF export failed:', e);
			toast.error($t('page.analytics.pdfFailed'));
		}
	}
</script>
<svelte:head>
	<title>{$t('page.analytics.title')} — ValphaSignet</title>
</svelte:head>
<div class="space-y-6">
	<!-- Page header (title + overflow menu only — range selector lives in hero) -->
	<div class="flex items-center justify-between">
		<div>
			<div class="flex items-center gap-2">
				<h1 class="text-2xl font-semibold">{$t('page.analytics.title')}</h1>
				<Badge variant="outline" class="text-muted-foreground">{$t('page.analytics.investorPlan')}</Badge>
			</div>
			<p class="text-sm text-muted-foreground">{$t('page.analytics.subtitle')}</p>
		</div>
		<!-- Overflow menu only exists when there's data to act on (was always
		     rendered: signed-out/empty users could export a zero-row PDF or
		     open the destructive reset dialog). -->
		{#if auth.isSignedIn && !a.isLoading && !a.error && equitySlice.length >= 2}
			<DropdownMenu.Root>
				<DropdownMenu.Trigger
					class="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
					aria-label="More actions"
				>
					<MoreVertical class="h-4 w-4" />
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end">
					<DropdownMenu.Item onclick={exportAnalyticsPdf}>
						<FileDown class="mr-2 h-4 w-4" />
						{$t('page.analytics.exportPdf')}
					</DropdownMenu.Item>
					<DropdownMenu.Separator />
					<DropdownMenu.Item variant="destructive" onclick={() => (resetOpen = true)}>
						{$t('page.analytics.resetData')}
					</DropdownMenu.Item>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		{/if}
	</div>

	<ResetDataDialog bind:open={resetOpen} />

	{#if !auth.isLoaded}
		<Skeleton class="h-24 w-full" />
	{:else if !auth.isSignedIn}
		<Card>
			<CardHeader>
				<CardTitle>{$t('page.analytics.signinTitle')}</CardTitle>
				<CardDescription>{$t('page.analytics.signinBody')}</CardDescription>
			</CardHeader>
		</Card>
	{:else if a.isLoading}
		<ShimmerPreload label="Loading analytics" cards={6} hero heroClass="h-[360px]" />
	{:else if a.error}
		<Card>
			<CardHeader>
				<CardTitle>{$t('page.analytics.loadError')}</CardTitle>
				<CardDescription>{a.error}</CardDescription>
			</CardHeader>
		</Card>
	{:else if equitySlice.length < 2}
		<!-- No equity history at all — onboarding CTA -->
		<Card>
			<CardHeader class="text-center">
				<CardTitle>{$t('page.analytics.empty.title')}</CardTitle>
				<CardDescription class="mx-auto max-w-md">
					{$t('page.analytics.empty.body')}
				</CardDescription>
			</CardHeader>
			<CardContent class="flex justify-center">
				<Button href="/wallet">{$t('page.analytics.empty.cta')}</Button>
			</CardContent>
		</Card>
	{:else}
		<!-- HERO: big Total Return + sparkline watermark + range selector -->
		<AnalyticsHero
			totalReturn={scoped.totalReturn}
			totalReturnPct={scoped.totalReturnPct}
			{hasReturn}
			alpha={scoped.alpha}
			sparkline={heroSparkline}
			range={effectiveRange}
			enabledRanges={enabledRanges}
			onRangeChange={(k) => (range = k)}
		/>

		<!-- KPI STRIP: 5 compact cards with sparklines -->
		<AnalyticsKpiStrip
			cards={[
				{
					key: 'sharpe',
					label: $t('kpi.sharpe'),
					value: ratio(scoped.sharpe),
					sparkline: sharpeSpark,
					trend: scoped.sharpe === null ? 'muted' : scoped.sharpe >= 1 ? 'up' : scoped.sharpe < 0 ? 'down' : 'flat',
					hint: $t('kpi.hint.annualized'),
					valueClass: scoped.sharpe === null ? 'text-muted-foreground' : colorFor(scoped.sharpe)
				},
				{
					key: 'winRate',
					label: $t('kpi.winRate'),
					value: hasTrades ? pct(scoped.tradeStats.winRate, 1) : '—',
					sparkline: winRateSpark,
					trend: hasTrades ? (scoped.tradeStats.winRate >= 0.5 ? 'up' : 'down') : 'muted',
					hint: hasTrades
						? $t('kpi.hint.winsLosses', { w: scoped.tradeStats.wins, l: scoped.tradeStats.losses })
						: $t('kpi.hint.noTrades'),
					valueClass: hasTrades ? '' : 'text-muted-foreground'
				},
				{
					key: 'maxDD',
					label: $t('kpi.maxDrawdown'),
					value: pct(scoped.maxDrawdown.maxDrawdown),
					sparkline: ddSpark,
					trend: scoped.maxDrawdown.maxDrawdown < -0.1 ? 'down' : scoped.maxDrawdown.maxDrawdown < 0 ? 'flat' : 'muted',
					hint: $t('kpi.hint.peakToTrough'),
					valueClass: scoped.maxDrawdown.maxDrawdown < 0 ? 'text-red-500' : 'text-muted-foreground'
				},
				{
					key: 'cagr',
					label: $t('kpi.cagr'),
					value: pct(scoped.cagr),
					sparkline: cagrSpark,
					trend: scoped.cagr === null ? 'muted' : scoped.cagr >= 0.1 ? 'up' : scoped.cagr < 0 ? 'down' : 'flat',
					hint: $t('kpi.hint.annualizedGrowth'),
					valueClass: scoped.cagr === null ? 'text-muted-foreground' : colorFor(scoped.cagr)
				},
			{
				key: 'profitFactor',
				label: $t('kpi.profitFactor'),
				value: hasTrades ? ratio(scoped.tradeStats.profitFactor) : '—',
				sparkline: pfSpark,
				trend: hasTrades ? (scoped.tradeStats.profitFactor >= 1.5 ? 'up' : scoped.tradeStats.profitFactor < 1 ? 'down' : 'flat') : 'muted',
				hint: $t('kpi.hint.grossWinLoss'),
				valueClass: hasTrades ? '' : 'text-muted-foreground'
			},
			{
				key: 'vsBenchmark',
				label: $t('kpi.vsBenchmark'),
				value: scoped.alpha === null ? '—' : `${scoped.alpha >= 0 ? '+' : ''}${(scoped.alpha * 100).toFixed(1)} pp`,
				sparkline: [],
				trend: scoped.alpha === null ? 'muted' : scoped.alpha >= 0 ? 'up' : 'down',
				hint: scoped.benchmarkReturn === null
					? $t('kpi.hint.benchmarkUnavailable')
					: `Benchmark ${signedPct(scoped.benchmarkReturn)}`,
				valueClass: scoped.alpha === null ? 'text-muted-foreground' : colorFor(scoped.alpha)
			}
		]}
		/>

		<!-- CLOSED TRADES: the fills behind the range's numbers -->
		<Card>
			<CardHeader class="pb-2">
				<CardTitle>{$t('page.analytics.closedTrades')}</CardTitle>
				<CardDescription>
					{rangeLabel} · {tradeCountLabel} {$t('page.analytics.closedTrades').toLowerCase()}
				</CardDescription>
			</CardHeader>
			<CardContent class="pt-0">
				<TradesTable
					trades={scopedTrades}
					showSearch={false}
					emptyMessage={$t('page.analytics.noTradesInRange')}
				/>
			</CardContent>
		</Card>

		<!-- Growth of 100 (landing 05 Review parity): indexed shape view.
		     ADJUSTED index (cash-flow-adjusted) — the raw deposits+P&L series
		     made mid-range deposits read as gains / withdrawals as drawdowns
		     and contradicted the hero's adjusted return. -->
		<Card>
			<CardContent class="pb-2 pt-4">
				{#if chartMounted}
					<ChartReviewGrowth
						equity={growthIndexSlice}
						benchmark={benchmarkSlice}
						rangeLabel={rangeLabel}
					/>
				{:else}
					<Skeleton class="h-[300px] w-full" />
				{/if}
			</CardContent>
		</Card>

		<!-- Equity vs benchmark (full-width visual centerpiece) -->
		{#if chartMounted}
			<ChartAnalyticsEquity
				equity={equityChartSlice}
				benchmark={benchmarkSlice}
				portfolioReturnPct={scoped.totalReturnPct}
			/>
		{:else}
			<Skeleton class="h-[300px] w-full" />
		{/if}

		<!-- Row: Drawdown | Watchlist Movers -->
		<div class="grid gap-4 lg:grid-cols-2">
			{#if chartMounted}
				<ChartAnalyticsDrawdown series={scoped.maxDrawdown.series} />
				<ChartWatchlistBars
					symbols={watchSymbols}
					quotes={watchQuotes.data ?? {}}
					loading={watchlist.isPending || watchQuotes.isPending}
				/>
			{:else}
				<Skeleton class="h-[260px] w-full" />
				<Skeleton class="h-[260px] w-full" />
			{/if}
		</div>

		<!-- Row: Benchmark Comparison | Trade Statistics -->
		<div class="grid gap-4 lg:grid-cols-2">
			<Card>
			<CardHeader class="pb-2">
				<CardTitle>{$t('page.analytics.benchmarkComparison')}</CardTitle>
				<CardDescription>{$t('page.analytics.benchmarkVs', { range: rangeLabel })}</CardDescription>
			</CardHeader>
			<CardContent class="pt-0">
				{#if scoped.benchmarkReturn === null}
					<p class="py-4 text-center text-sm text-muted-foreground">
						{$t('page.analytics.benchmarkUnavailableBody')}
					</p>
					{:else}
						<dl class="grid grid-cols-3 gap-2 font-mono text-sm tabular-nums">
							<div>
								<dt class="font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Portfolio</dt>
								<dd class="min-w-0 truncate font-medium {hasReturn ? colorFor(scoped.totalReturnPct) : 'text-muted-foreground'}">
									{hasReturn ? signedPct(scoped.totalReturnPct) : '—'}
								</dd>
							</div>
							<div>
								<dt class="font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground">SPY</dt>
								<dd class="min-w-0 truncate font-medium {colorFor(scoped.benchmarkReturn)}">{signedPct(scoped.benchmarkReturn)}</dd>
							</div>
							<div>
								<dt class="font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Alpha</dt>
								<dd class="min-w-0 truncate font-medium {scoped.alpha === null ? 'text-muted-foreground' : colorFor(scoped.alpha)}">{signedPct(scoped.alpha)}</dd>
							</div>
						</dl>
					{/if}
				</CardContent>
			</Card>

			<Card>
			<CardHeader class="pb-2">
				<CardTitle>{$t('page.analytics.tradeStats')}</CardTitle>
				<CardDescription>
					{hasTrades
						? $t('page.analytics.fromTrades', { n: scoped.tradeStats.totalTrades })
						: $t('kpi.hint.noTrades')}
				</CardDescription>
			</CardHeader>
			<CardContent class="pt-0">
				{#if hasTrades}
					<dl class="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
						<div>
							<dt class="text-xs text-muted-foreground">{$t('kpi.avgWin')}</dt>
							<dd class="font-medium text-emerald-500 tabular-nums">{currency(scoped.tradeStats.avgWin)}</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">{$t('kpi.avgLoss')}</dt>
							<dd class="font-medium text-red-500 tabular-nums">{currency(scoped.tradeStats.avgLoss)}</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">{$t('kpi.expectancy')}</dt>
							<dd class="min-w-0 truncate font-medium tabular-nums {colorFor(scoped.tradeStats.expectancy)}">{currency(scoped.tradeStats.expectancy)}</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">{$t('kpi.bestTrade')}</dt>
							<dd class="font-medium text-emerald-500 tabular-nums">{currency(scoped.tradeStats.bestTrade)}</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">{$t('kpi.worstTrade')}</dt>
							<dd class="font-medium text-red-500 tabular-nums">{currency(scoped.tradeStats.worstTrade)}</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">{$t('kpi.netPnl')}</dt>
							<dd class="min-w-0 truncate font-medium tabular-nums {colorFor(scoped.tradeStats.totalPnl)}">{currency(scoped.tradeStats.totalPnl)}</dd>
						</div>
					</dl>
				{:else}
					<div class="flex flex-col items-center gap-2 py-4 text-center">
						<p class="text-sm text-muted-foreground">
							{$t('page.analytics.noClosedTradesBody')}
						</p>
						<Button variant="outline" size="sm" href="/dashboard">{$t('page.analytics.goToHoldings')}</Button>
					</div>
				{/if}
			</CardContent>
		</Card>
		</div>

		<!-- Trade history · last 5 fills (landing 05 Review parity — closed
		     fills only: the ledger has no Buy rows) -->
		<Card>
		<CardHeader class="pb-2">
			<div class="flex flex-wrap items-baseline justify-between gap-3">
				<CardTitle>{$t('page.analytics.tradeHistory')}</CardTitle>
				<span class="text-xs font-medium uppercase tracking-wider text-muted-foreground">
					{rangeLabel}
				</span>
			</div>
		</CardHeader>
		<CardContent class="pt-0">
			{#if scopedTrades.length === 0}
				<p class="py-6 text-center text-sm text-muted-foreground">
					{$t('page.analytics.noClosedFills')}
				</p>
			{:else}
				<div class="overflow-x-auto">
					<table class="w-full text-left text-sm">
						<thead>
							<tr class="border-b text-xs uppercase tracking-wider text-muted-foreground">
								<th class="py-2.5 pr-3 font-normal">{$t('page.analytics.col.filled')}</th>
								<th class="hidden px-3 py-2.5 font-normal sm:table-cell">{$t('page.analytics.col.side')}</th>
								<th class="px-3 py-2.5 font-normal">{$t('page.analytics.col.symbol')}</th>
								<th class="hidden px-3 py-2.5 text-right font-normal sm:table-cell">{$t('page.analytics.col.qty')}</th>
								<th class="px-3 py-2.5 text-right font-normal">{$t('page.analytics.col.price')}</th>
								<th class="py-2.5 pl-3 text-right font-normal">{$t('page.analytics.col.realised')}</th>
							</tr>
						</thead>
							<tbody>
								{#each scopedTrades.slice(0, 5) as trade, i (trade.closed_at + trade.symbol + i)}
								<!-- Key includes the INDEX: two partial closes of the same symbol in
								     the same second collide on closed_at+symbol alone (no id in this
								     digest) and broke the table with key_must_be_unique. -->
									<tr class="border-b last:border-0">
										<td class="py-3 pr-3 tabular-nums text-muted-foreground">
											{new Date(trade.closed_at).toLocaleDateString(locale($lang), { month: 'short', day: 'numeric' })}
											<span class="text-xs">
												{new Date(trade.closed_at).toLocaleTimeString(locale($lang), { hour: '2-digit', minute: '2-digit', hour12: false })}
											</span>
										</td>
									<td class="hidden px-3 py-3 sm:table-cell">
										<span class="text-xs uppercase tracking-wider text-muted-foreground">{$t('page.analytics.sell')}</span>
									</td>
										<td class="px-3 py-3 font-medium tabular-nums">{trade.symbol}</td>
										<td class="hidden px-3 py-3 text-right tabular-nums text-muted-foreground sm:table-cell">
											{trade.quantity ?? '—'}
										</td>
										<td class="px-3 py-3 text-right tabular-nums text-muted-foreground">
											{trade.exit_price != null ? currency(trade.exit_price) : '—'}
										</td>
										<td class="py-3 pl-3 text-right tabular-nums {trade.pnl >= 0 ? 'text-emerald-500' : 'text-red-500'}">
											{trade.pnl != null
												? `${trade.pnl >= 0 ? '+' : '-'}${currency(Math.abs(trade.pnl))}`
												: '—'}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
			</CardContent>
		</Card>
	{/if}
</div>
