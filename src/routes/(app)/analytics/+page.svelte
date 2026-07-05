<script lang="ts">
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import ChartAnalyticsEquity from '$lib/charts/ChartAnalyticsEquity.svelte';
	import ChartAnalyticsDrawdown from '$lib/charts/ChartAnalyticsDrawdown.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useAnalytics, computeScopedMetrics } from '$lib/queries/analytics.svelte';
	import { RANGE_DEFS, availableRanges, sliceSeries } from '$lib/analytics/ranges';
	import type { RangeKey } from '$lib/analytics/types';

	const auth = useAuth();
	const a = useAnalytics();

	let range = $state<RangeKey>('all');

	const enabledRanges = $derived(availableRanges(a.equitySeries));

	// Clamp selection to a range that actually has data when the user switches
	// accounts / the series reloads. Falls back to "all" if nothing fits.
	const effectiveRange = $derived<RangeKey>(
		enabledRanges.has(range) ? range : enabledRanges.has('all') ? 'all' : [...enabledRanges][0] ?? 'all'
	);

	const equitySlice = $derived(sliceSeries(a.equitySeries, effectiveRange));
	const benchmarkSlice = $derived(
		a.benchmarkSeries ? sliceSeries(a.benchmarkSeries, effectiveRange) : null
	);

	const scoped = $derived(
		computeScopedMetrics(equitySlice, a.closedTrades, a.benchmarkSeries ? benchmarkSlice : null)
	);

	const currency = (n: number) =>
		n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

	const signedPct = (n: number | null) =>
		n === null ? '—' : `${n >= 0 ? '+' : ''}${(n * 100).toFixed(2)}%`;

	const pct = (n: number | null, digits = 2) =>
		n === null ? '—' : `${(n * 100).toFixed(digits)}%`;

	const ratio = (n: number | null, digits = 2) =>
		n === null ? '—' : (Number.isFinite(n) ? n.toFixed(digits) : '∞');

	const colorFor = (n: number | null | undefined) =>
		n === null || n === undefined ? '' : n >= 0 ? 'text-emerald-500' : 'text-red-500';
</script>

<div class="space-y-6">
	<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<div>
			<h1 class="text-2xl font-semibold">Analytics</h1>
			<p class="text-sm text-muted-foreground">Performance, risk, and benchmark-relative returns</p>
		</div>
		<div class="flex flex-wrap gap-1">
			{#each RANGE_DEFS as r (r.value)}
				<button
					type="button"
					disabled={!enabledRanges.has(r.value)}
					class="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors
						{effectiveRange === r.value
						? 'border-foreground/20 bg-foreground text-background'
						: 'border-input bg-background hover:bg-accent'}
						disabled:cursor-not-allowed disabled:opacity-40"
					onclick={() => (range = r.value)}
				>
					{r.label}
				</button>
			{/each}
		</div>
	</div>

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
		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			{#each Array(6) as _}
				<Skeleton class="h-24 w-full" />
			{/each}
		</div>
		<Skeleton class="h-[360px] w-full" />
	{:else if a.error}
		<Card>
			<CardHeader>
				<CardTitle>Couldn't load analytics</CardTitle>
				<CardDescription>{a.error}</CardDescription>
			</CardHeader>
		</Card>
	{:else if equitySlice.length < 2}
		<Card>
			<CardHeader>
				<CardTitle>No performance history yet</CardTitle>
				<CardDescription>
					Add a deposit or close a trade to start building the equity curve that powers these metrics.
				</CardDescription>
			</CardHeader>
		</Card>
	{:else}
		<!-- KPI cards -->
		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Total Return ({effectiveRange === 'all' ? 'All time' : effectiveRange.toUpperCase()})</CardDescription>
					<CardTitle class="text-2xl {colorFor(scoped.totalReturn)}">
						{currency(scoped.totalReturn)}
					</CardTitle>
					<p class="text-xs {colorFor(scoped.totalReturnPct)}">{signedPct(scoped.totalReturnPct)}</p>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Win Rate</CardDescription>
					<CardTitle class="text-2xl">{pct(scoped.tradeStats.winRate, 1)}</CardTitle>
					<p class="text-xs text-muted-foreground">
						{scoped.tradeStats.wins}W / {scoped.tradeStats.losses}L
					</p>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Sharpe Ratio</CardDescription>
					<CardTitle class="text-2xl {colorFor(scoped.sharpe)}">
						{ratio(scoped.sharpe)}
					</CardTitle>
					<p class="text-xs text-muted-foreground">Annualized, rf = 0</p>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Max Drawdown</CardDescription>
					<CardTitle class="text-2xl text-red-500">{pct(scoped.maxDrawdown.maxDrawdown)}</CardTitle>
					<p class="text-xs text-muted-foreground">Peak to trough</p>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>CAGR</CardDescription>
					<CardTitle class="text-2xl {colorFor(scoped.cagr)}">{pct(scoped.cagr)}</CardTitle>
					<p class="text-xs text-muted-foreground">Annualized growth</p>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Profit Factor</CardDescription>
					<CardTitle class="text-2xl {colorFor(scoped.tradeStats.profitFactor === Infinity ? null : scoped.tradeStats.profitFactor - 1)}">
						{ratio(scoped.tradeStats.profitFactor)}
					</CardTitle>
					<p class="text-xs text-muted-foreground">Gross win / gross loss</p>
				</CardHeader>
			</Card>
		</div>

		<!-- Equity vs benchmark -->
		<ChartAnalyticsEquity
			equity={equitySlice}
			benchmark={benchmarkSlice}
			loading={a.isLoading}
		/>

		<!-- Drawdown -->
		<ChartAnalyticsDrawdown series={scoped.maxDrawdown.series} loading={a.isLoading} />

		<!-- Benchmark-relative + trade stats -->
		<div class="grid gap-4 lg:grid-cols-2">
			<Card>
				<CardHeader class="pb-2">
					<CardTitle>Benchmark Comparison</CardTitle>
					<CardDescription>vs SPY over {effectiveRange === 'all' ? 'all time' : effectiveRange.toUpperCase()}</CardDescription>
				</CardHeader>
				<CardContent class="pt-0">
					<dl class="grid grid-cols-3 gap-2 text-sm">
						<div>
							<dt class="text-xs text-muted-foreground">Portfolio</dt>
							<dd class="font-medium {colorFor(scoped.totalReturnPct)}">{signedPct(scoped.totalReturnPct)}</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">SPY</dt>
							<dd class="font-medium {colorFor(scoped.benchmarkReturn)}">{signedPct(scoped.benchmarkReturn)}</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">Alpha</dt>
							<dd class="font-medium {colorFor(scoped.alpha)}">{signedPct(scoped.alpha)}</dd>
						</div>
					</dl>
				</CardContent>
			</Card>

			<Card>
				<CardHeader class="pb-2">
					<CardTitle>Trade Statistics</CardTitle>
					<CardDescription>From {scoped.tradeStats.totalTrades} closed trade{scoped.tradeStats.totalTrades === 1 ? '' : 's'}</CardDescription>
				</CardHeader>
				<CardContent class="pt-0">
					<dl class="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
						<div>
							<dt class="text-xs text-muted-foreground">Avg Win</dt>
							<dd class="font-medium text-emerald-500">{currency(scoped.tradeStats.avgWin)}</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">Avg Loss</dt>
							<dd class="font-medium text-red-500">{currency(scoped.tradeStats.avgLoss)}</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">Expectancy</dt>
							<dd class="font-medium {colorFor(scoped.tradeStats.expectancy)}">{currency(scoped.tradeStats.expectancy)}</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">Best Trade</dt>
							<dd class="font-medium text-emerald-500">{currency(scoped.tradeStats.bestTrade)}</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">Worst Trade</dt>
							<dd class="font-medium text-red-500">{currency(scoped.tradeStats.worstTrade)}</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">Net P&amp;L</dt>
							<dd class="font-medium {colorFor(scoped.tradeStats.totalPnl)}">{currency(scoped.tradeStats.totalPnl)}</dd>
						</div>
					</dl>
				</CardContent>
			</Card>
		</div>
	{/if}
</div>
