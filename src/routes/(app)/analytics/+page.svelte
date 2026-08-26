<script lang="ts">
	import { useHydrate } from '@tanstack/svelte-query';
	import { untrack } from 'svelte';
	import { browser } from '$app/environment';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import ShimmerPreload from '$lib/components/ShimmerPreload.svelte';
	import ResetDataDialog from '$lib/components/ResetDataDialog.svelte';
	import AnalyticsHero from '$lib/components/AnalyticsHero.svelte';
	import AnalyticsKpiStrip from '$lib/components/AnalyticsKpiStrip.svelte';
	import TradesTable from '$lib/components/TradesTable.svelte';
	import ChartAnalyticsEquity from '$lib/charts/ChartAnalyticsEquity.svelte';
	import ChartAnalyticsDrawdown from '$lib/charts/ChartAnalyticsDrawdown.svelte';
	import ChartWatchlistBars from '$lib/charts/ChartWatchlistBars.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useAnalytics, computeScopedMetrics } from '$lib/queries/analytics.svelte';
	import { useWatchlist } from '$lib/queries/watchlist.svelte';
	import { useQuotes } from '$lib/queries/portfolio.svelte';
	import { availableRanges, sliceSeries } from '$lib/analytics/ranges';
	import type { RangeKey } from '$lib/analytics/types';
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
import TrendingUp from '@lucide/svelte/icons/trending-up';
import TrendingDown from '@lucide/svelte/icons/trending-down';
import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
import ArrowDownRight from '@lucide/svelte/icons/arrow-down-right';
import Wallet from '@lucide/svelte/icons/wallet';
import Scale from '@lucide/svelte/icons/scale';
import CircleDollarSign from '@lucide/svelte/icons/circle-dollar-sign';
import { Badge } from '$lib/components/ui/badge';
import { CardAction } from '$lib/components/ui/card';
	import FileDown from '@lucide/svelte/icons/file-down';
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
	const watchSymbols = $derived.by(() => {
		const wl = (watchlist.data ?? []).map((r) => r.symbol);
		if (wl.length > 0) return wl;
		return [...new Set(a.closedTrades.map((t) => t.symbol))];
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
	// Chart components render against a flat {date, value} series; project out
	// the deposits+realized P&L roll-up here rather than inside the chart so the
	// chart stays generic and reusable.
	const equityChartSlice = $derived(
		equitySlice.map((p) => ({ date: p.date, value: p.deposits + p.realizedPnl }))
	);
	const benchmarkSlice = $derived(
		a.benchmarkSeries ? sliceSeries(a.benchmarkSeries, effectiveRange) : null
	);

	const scoped = $derived(
		computeScopedMetrics(equitySlice, a.closedTrades, a.benchmarkSeries ? benchmarkSlice : null)
	);

	// Range-filtered closed trades (mirrors the filter inside computeScopedMetrics
	// so per-trade sparklines — cumulativeWinRate, cumulativeProfitFactor — see
	// the same set the trade-stats KPIs were computed from).
	const scopedTrades = $derived.by(() => {
		if (equitySlice.length === 0) return [];
		const rangeStart = equitySlice[0].date.getTime();
		return a.closedTrades.filter((t) => {
			const ts = new Date(t.closed_at).getTime();
			return !Number.isNaN(ts) && ts >= rangeStart;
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

	const rangeLabel = $derived(effectiveRange === 'all' ? 'All time' : effectiveRange.toUpperCase());

	// Honest trade count when the 500-trade window caps the digest.
	const tradeCountLabel = $derived(
		scopedTrades.length < a.totalTrades
			? `${scopedTrades.length} of ${a.totalTrades}`
			: `${scopedTrades.length}`
	);

	// --- Sparkline derivations (per KPI) --------------------------------------
	// Hero: cumulative return % trajectory across the slice.
	const heroSparkline = $derived(equityToReturnSparkline(equitySlice));

	// KPI strip values + sparklines.
	const sharpeSpark = $derived(tail(rollingSharpe(scoped.dailyReturns, 30)));
	const winRateSpark = $derived(tail(cumulativeWinRate(scopedTrades)));
	const ddSpark = $derived(tail(drawdownSparkline(scoped.maxDrawdown.series)));
	const cagrSparkRaw = $derived(rollingCagr(equitySlice));
	const cagrSpark = $derived(tail(cagrSparkRaw.filter((v): v is number => v !== null)));
	const pfSpark = $derived(tail(cumulativeProfitFactor(scopedTrades)));

	let resetOpen = $state(false);

	async function exportAnalyticsPdf(): Promise<void> {
		const pdfColumns: PdfColumn<{ date: string; value: number }>[] = [
			{ header: 'Date', value: (p) => p.date, align: 'left' },
			{ header: 'Equity Value', value: (p) => currency(p.value), align: 'right' }
		];
		const equityRows = equityChartSlice.map((p) => ({
			date: p.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
			value: p.value
		}));
		exportPdfTable({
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
	}
</script>
<svelte:head>
	<title>{$t('page.analytics.title')} — ValphaSignet</title>
</svelte:head>
<div class="space-y-6">
	<!-- Page header (title + overflow menu only — range selector lives in hero) -->
	<div class="flex items-center justify-between">
		<div>
			<h1 class="text-2xl font-semibold">{$t('page.analytics.title')}</h1>
			<p class="text-sm text-muted-foreground">{$t('page.analytics.subtitle')}</p>
		</div>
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
					Export PDF
				</DropdownMenu.Item>
				<DropdownMenu.Separator />
				<DropdownMenu.Item variant="destructive" onclick={() => (resetOpen = true)}>
					Reset analytics data…
				</DropdownMenu.Item>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</div>

	<ResetDataDialog bind:open={resetOpen} />

	{#if !auth.isLoaded}
		<Skeleton class="h-24 w-full" />
	{:else if !auth.isSignedIn}
		<Card>
			<CardHeader>
				<CardTitle>Sign in</CardTitle>
				<CardDescription>Sign in to view your performance analytics.</CardDescription>
			</CardHeader>
		</Card>
	{:else if a.isLoading}
		<ShimmerPreload label="Loading analytics" cards={6} hero heroClass="h-[360px]" />
	{:else if a.error}
		<Card>
			<CardHeader>
				<CardTitle>Couldn't load analytics</CardTitle>
				<CardDescription>{a.error}</CardDescription>
			</CardHeader>
		</Card>
	{:else if equitySlice.length < 2}
		<!-- No equity history at all — onboarding CTA -->
		<Card>
			<CardHeader class="text-center">
				<CardTitle>No performance history yet</CardTitle>
				<CardDescription class="mx-auto max-w-md">
					Add a deposit or close a trade to start building the equity curve that powers these metrics.
				</CardDescription>
			</CardHeader>
			<CardContent class="flex justify-center">
				<Button href="/wallet">Go to Wallet</Button>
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
					label: 'Sharpe',
					value: ratio(scoped.sharpe),
					sparkline: sharpeSpark,
					trend: scoped.sharpe === null ? 'muted' : scoped.sharpe >= 1 ? 'up' : scoped.sharpe < 0 ? 'down' : 'flat',
					hint: 'Annualized',
					valueClass: scoped.sharpe === null ? 'text-muted-foreground' : colorFor(scoped.sharpe)
				},
				{
					key: 'winRate',
					label: 'Win Rate',
					value: hasTrades ? pct(scoped.tradeStats.winRate, 1) : '—',
					sparkline: winRateSpark,
					trend: hasTrades ? (scoped.tradeStats.winRate >= 0.5 ? 'up' : 'down') : 'muted',
					hint: hasTrades ? `${scoped.tradeStats.wins}W / ${scoped.tradeStats.losses}L` : 'No closed trades',
					valueClass: hasTrades ? '' : 'text-muted-foreground'
				},
				{
					key: 'maxDD',
					label: 'Max Drawdown',
					value: pct(scoped.maxDrawdown.maxDrawdown),
					sparkline: ddSpark,
					trend: scoped.maxDrawdown.maxDrawdown < -0.1 ? 'down' : scoped.maxDrawdown.maxDrawdown < 0 ? 'flat' : 'muted',
					hint: 'Peak to trough',
					valueClass: scoped.maxDrawdown.maxDrawdown < 0 ? 'text-red-500' : 'text-muted-foreground'
				},
				{
					key: 'cagr',
					label: 'CAGR',
					value: pct(scoped.cagr),
					sparkline: cagrSpark,
					trend: scoped.cagr === null ? 'muted' : scoped.cagr >= 0.1 ? 'up' : scoped.cagr < 0 ? 'down' : 'flat',
					hint: 'Annualized growth',
					valueClass: scoped.cagr === null ? 'text-muted-foreground' : colorFor(scoped.cagr)
				},
				{
					key: 'profitFactor',
					label: $t('kpi.profitFactor'),
					value: hasTrades ? ratio(scoped.tradeStats.profitFactor) : '—',
					sparkline: pfSpark,
					trend: hasTrades ? (scoped.tradeStats.profitFactor >= 1.5 ? 'up' : scoped.tradeStats.profitFactor < 1 ? 'down' : 'flat') : 'muted',
					hint: 'Gross win / loss',
					valueClass: hasTrades ? '' : 'text-muted-foreground'
				}
			]}
		/>

		<!-- CLOSED TRADES: the fills behind the range's numbers -->
		<Card>
			<CardHeader class="pb-2">
				<CardTitle>Closed Trades</CardTitle>
				<CardDescription>
					{rangeLabel} · {tradeCountLabel} closed trade{scopedTrades.length === 1 ? '' : 's'}
				</CardDescription>
			</CardHeader>
			<CardContent class="pt-0">
				<TradesTable
					trades={scopedTrades}
					showSearch={false}
					emptyMessage="No closed trades in this range."
				/>
			</CardContent>
		</Card>

		<!-- Equity vs benchmark (full-width visual centerpiece) -->
		{#if chartMounted}
			<ChartAnalyticsEquity
				equity={equityChartSlice}
				benchmark={benchmarkSlice}
				portfolioReturnPct={scoped.totalReturnPct}
				loading={a.isLoading}
			/>
		{:else}
			<Skeleton class="h-[300px] w-full" />
		{/if}

		<!-- Row: Drawdown | Watchlist Movers -->
		<div class="grid gap-4 lg:grid-cols-2">
			{#if chartMounted}
				<ChartAnalyticsDrawdown series={scoped.maxDrawdown.series} loading={a.isLoading} />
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
				<CardHeader>
					<CardTitle>Benchmark Comparison</CardTitle>
					<CardDescription>vs SPY over {rangeLabel}</CardDescription>
					<CardAction>
						<Badge variant="outline" class="tabular-nums {scoped.alpha === null ? '' : colorFor(scoped.alpha)}">
							Alpha {scoped.alpha === null ? '—' : signedPct(scoped.alpha)}
						</Badge>
					</CardAction>
				</CardHeader>
				<CardContent>
					{#if scoped.benchmarkReturn === null}
						<div class="flex h-[96px] flex-col items-center justify-center gap-1 rounded-md border border-dashed text-center text-sm text-muted-foreground">
							<TrendingUp class="size-4 opacity-50" />
							<p>Benchmark data unavailable right now.</p>
						</div>
					{:else}
						<dl class="grid grid-cols-3 gap-4 font-mono tabular-nums">
							<div class="flex flex-col gap-1">
								<dt class="flex items-center gap-1.5 font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
									<Wallet class="size-3" /> Portfolio
								</dt>
								<dd class="truncate text-lg font-semibold {hasReturn ? colorFor(scoped.totalReturnPct) : 'text-muted-foreground'}">
									{hasReturn ? signedPct(scoped.totalReturnPct) : '—'}
								</dd>
							</div>
							<div class="flex flex-col gap-1">
								<dt class="flex items-center gap-1.5 font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
									<TrendingUp class="size-3" /> SPY
								</dt>
								<dd class="truncate text-lg font-semibold {colorFor(scoped.benchmarkReturn)}">{signedPct(scoped.benchmarkReturn)}</dd>
							</div>
							<div class="flex flex-col gap-1">
								<dt class="flex items-center gap-1.5 font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
									<ArrowUpRight class="size-3" /> Alpha
								</dt>
								<dd class="truncate text-lg font-semibold {scoped.alpha === null ? 'text-muted-foreground' : colorFor(scoped.alpha)}">{signedPct(scoped.alpha)}</dd>
							</div>
						</dl>
					{/if}
				</CardContent>
			</Card>

						<Card>
				<CardHeader>
					<CardTitle>Trade Statistics</CardTitle>
					<CardDescription>
						{hasTrades
							? `From ${scoped.tradeStats.totalTrades} closed trade${scoped.tradeStats.totalTrades === 1 ? '' : 's'}`
							: 'No closed trades in this range'}
					</CardDescription>
				</CardHeader>
				<CardContent>
					{#if hasTrades}
						<div class="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
							<div class="flex flex-col gap-1">
								<dt class="flex items-center gap-1.5 font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground"><TrendingUp class="size-3 text-emerald-500" /> Avg Win</dt>
								<dd class="font-mono text-sm font-semibold tabular-nums">{currency(scoped.tradeStats.avgWin)}</dd>
							</div>
							<div class="flex flex-col gap-1">
								<dt class="flex items-center gap-1.5 font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground"><TrendingDown class="size-3 text-red-500" /> Avg Loss</dt>
								<dd class="font-mono text-sm font-semibold tabular-nums">{currency(scoped.tradeStats.avgLoss)}</dd>
							</div>
							<div class="flex flex-col gap-1">
								<dt class="flex items-center gap-1.5 font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground"><Scale class="size-3" /> Expectancy</dt>
								<dd class="font-mono truncate text-sm font-semibold tabular-nums {colorFor(scoped.tradeStats.expectancy)}">{currency(scoped.tradeStats.expectancy)}</dd>
							</div>
							<div class="flex flex-col gap-1">
								<dt class="flex items-center gap-1.5 font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground"><ArrowUpRight class="size-3" /> Best Trade</dt>
								<dd class="font-mono text-sm font-semibold tabular-nums text-emerald-600">{currency(scoped.tradeStats.bestTrade)}</dd>
							</div>
							<div class="flex flex-col gap-1">
								<dt class="flex items-center gap-1.5 font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground"><ArrowDownRight class="size-3" /> Worst Trade</dt>
								<dd class="font-mono text-sm font-semibold tabular-nums text-red-500">{currency(scoped.tradeStats.worstTrade)}</dd>
							</div>
							<div class="flex flex-col gap-1">
								<dt class="flex items-center gap-1.5 font-sans text-[10px] font-medium uppercase tracking-wider text-muted-foreground"><CircleDollarSign class="size-3" /> Net P&amp;L</dt>
								<dd class="font-mono truncate text-sm font-semibold tabular-nums {colorFor(scoped.tradeStats.totalPnl)}">{currency(scoped.tradeStats.totalPnl)}</dd>
							</div>
						</div>
					{:else}
						<div class="flex h-[96px] flex-col items-center justify-center gap-2 rounded-md border border-dashed text-center text-sm text-muted-foreground">
							<p>Close a trade to see win rate, profit factor, and expectancy.</p>
							<Button variant="outline" size="sm" href="/dashboard">Go to Holdings</Button>
						</div>
					{/if}
				</CardContent>
			</Card>
		</div>
	{/if}
</div>
