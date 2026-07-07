<script lang="ts">
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import { Alert, AlertTitle, AlertDescription } from '$lib/components/ui/alert';
	import { Input } from '$lib/components/ui/input';
	import ShimmerPreload from '$lib/components/ShimmerPreload.svelte';
	import ChartAnalyticsEquity from '$lib/charts/ChartAnalyticsEquity.svelte';
	import ChartAnalyticsDrawdown from '$lib/charts/ChartAnalyticsDrawdown.svelte';
	import ChartWatchlistBars from '$lib/charts/ChartWatchlistBars.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useAnalytics, computeScopedMetrics } from '$lib/queries/analytics.svelte';
	import { useWatchlist } from '$lib/queries/watchlist.svelte';
	import { useQuotes } from '$lib/queries/portfolio.svelte';
	import { getQueryClient } from '$lib/queries/query-client';
	import { RANGE_DEFS, availableRanges, sliceSeries } from '$lib/analytics/ranges';
	import type { RangeKey } from '$lib/analytics/types';
	import MoreVertical from '@lucide/svelte/icons/more-vertical';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';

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
	const benchmarkSlice = $derived(
		a.benchmarkSeries ? sliceSeries(a.benchmarkSeries, effectiveRange) : null
	);

	const scoped = $derived(
		computeScopedMetrics(equitySlice, a.closedTrades, a.benchmarkSeries ? benchmarkSlice : null)
	);

	// Distinguish "no data yet" from a genuine zero. A flat $0 return with no
	// closed trades means the user hasn't started trading — show muted
	// placeholders instead of a wall of misleading zeros.
	const hasTrades = $derived(scoped.tradeStats.totalTrades > 0);
	const hasReturn = $derived(Math.abs(scoped.totalReturnPct) > 0.0001);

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

	const rangeLabel = $derived(effectiveRange === 'all' ? 'All time' : effectiveRange.toUpperCase());

	// --- Reset analytics data (destructive, type-to-confirm) ----------------
	let resetOpen = $state(false);
	let resetSubmitting = $state(false);
	let resetError = $state<string | null>(null);
	let resetConfirmText = $state('');
	let resetResult = $state<{ trades: number; entries: number; positions: number } | null>(null);

	const canExecuteReset = $derived(
		resetConfirmText.trim().toUpperCase() === 'RESET' && !resetSubmitting
	);

	function openReset() {
		resetError = null;
		resetConfirmText = '';
		resetResult = null;
		resetOpen = true;
	}

	async function submitReset(): Promise<void> {
		resetSubmitting = true;
		resetError = null;
		try {
			const res = await fetch('/api/assets', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'reset' })
			});
			if (!res.ok) {
				const j = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(j.error || `Failed (${res.status})`);
			}
			const data = (await res.json()) as { deleted?: { trades: number; entries: number; positions: number } };
			resetResult = data.deleted ?? { trades: 0, entries: 0, positions: 0 };
			const qc = getQueryClient();
			await qc.invalidateQueries({ queryKey: ['auth'] });
			await qc.invalidateQueries({ queryKey: ['quotes'] });
		} catch (err) {
			resetError = err instanceof Error ? err.message : 'Failed to reset data.';
		} finally {
			resetSubmitting = false;
		}
	}
</script>

<div class="space-y-6">
	<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<div>
			<h1 class="text-2xl font-semibold">Analytics</h1>
			<p class="text-sm text-muted-foreground">Performance, risk, and benchmark-relative returns</p>
		</div>
		<div class="flex flex-wrap items-center gap-1">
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

			<!-- Reset (destructive) -->
			<DropdownMenu.Root>
				<DropdownMenu.Trigger
					class="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
					aria-label="More actions"
				>
					<MoreVertical class="h-4 w-4" />
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end">
					<DropdownMenu.Item
						variant="destructive"
						onclick={openReset}
					>
						Reset analytics data…
					</DropdownMenu.Item>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		</div>
	</div>

	<!-- Reset confirmation dialog (type-to-confirm) -->
	<Dialog.Root bind:open={resetOpen}>
		<Dialog.Content class="sm:max-w-md">
			{#if resetResult}
				<!-- Success state -->
				<Dialog.Header>
					<Dialog.Title>Data reset complete</Dialog.Title>
					<Dialog.Description>
						Deleted {resetResult.trades} trade{resetResult.trades === 1 ? '' : 's'},
						{resetResult.positions} position{resetResult.positions === 1 ? '' : 's'},
						{resetResult.entries} balance entr{resetResult.entries === 1 ? 'y' : 'ies'}.
						Your cash balance was kept.
					</Dialog.Description>
				</Dialog.Header>
				<Dialog.Footer>
					<Button variant="outline" onclick={() => { resetOpen = false; resetResult = null; }}>
						Done
					</Button>
				</Dialog.Footer>
			{:else}
				<!-- Confirmation state -->
				<Dialog.Header>
					<Dialog.Title>Reset all data?</Dialog.Title>
				</Dialog.Header>

				<Alert variant="destructive" class="mb-4">
					<TriangleAlert class="h-4 w-4" />
					<AlertTitle>This action cannot be undone</AlertTitle>
					<AlertDescription>
						Will permanently delete:
						<ul class="mt-1 list-inside list-disc">
							<li>All closed trades</li>
							<li>All open positions</li>
							<li>All balance entries</li>
						</ul>
						<span class="mt-1 block font-medium text-emerald-600">Cash balance is kept.</span>
					</AlertDescription>
				</Alert>

				<div class="flex flex-col gap-2">
					<label for="reset-confirm" class="text-sm font-medium">
						Type <kbd class="rounded border bg-muted px-1.5 py-0.5 text-xs font-bold">RESET</kbd> to confirm
					</label>
					<Input
						id="reset-confirm"
						bind:value={resetConfirmText}
						placeholder="RESET"
						autocomplete="off"
						class="uppercase"
					/>
				</div>

				{#if resetError}
					<p class="text-xs text-destructive">{resetError}</p>
				{/if}

				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (resetOpen = false)} disabled={resetSubmitting}>
						Cancel
					</Button>
					<Button type="button" variant="destructive" onclick={submitReset} disabled={!canExecuteReset}>
						{resetSubmitting ? 'Deleting…' : 'Permanently delete'}
					</Button>
				</Dialog.Footer>
			{/if}
		</Dialog.Content>
	</Dialog.Root>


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
		<!-- KPI cards -->
		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Total Return ({rangeLabel})</CardDescription>
					<CardTitle class="text-2xl tabular-nums {hasReturn ? colorFor(scoped.totalReturn) : 'text-muted-foreground'}">
						{hasReturn ? currency(scoped.totalReturn) : '—'}
					</CardTitle>
					<p class="text-xs tabular-nums {hasReturn ? colorFor(scoped.totalReturnPct) : 'text-muted-foreground'}">
						{hasReturn ? signedPct(scoped.totalReturnPct) : 'No returns yet'}
					</p>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Win Rate</CardDescription>
					<CardTitle class="text-2xl tabular-nums {hasTrades ? '' : 'text-muted-foreground'}">
						{hasTrades ? pct(scoped.tradeStats.winRate, 1) : '—'}
					</CardTitle>
					<p class="text-xs text-muted-foreground tabular-nums">
						{hasTrades ? `${scoped.tradeStats.wins}W / ${scoped.tradeStats.losses}L` : 'No closed trades'}
					</p>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Sharpe Ratio</CardDescription>
					<CardTitle class="text-2xl tabular-nums {scoped.sharpe === null ? 'text-muted-foreground' : colorFor(scoped.sharpe)}">
						{ratio(scoped.sharpe)}
					</CardTitle>
					<p class="text-xs text-muted-foreground">Annualized, rf = 0</p>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Max Drawdown</CardDescription>
					<CardTitle class="text-2xl tabular-nums {scoped.maxDrawdown.maxDrawdown < 0 ? 'text-red-500' : 'text-muted-foreground'}">
						{pct(scoped.maxDrawdown.maxDrawdown)}
					</CardTitle>
					<p class="text-xs text-muted-foreground">Peak to trough</p>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>CAGR</CardDescription>
					<CardTitle class="text-2xl tabular-nums {scoped.cagr === null ? 'text-muted-foreground' : colorFor(scoped.cagr)}">
						{pct(scoped.cagr)}
					</CardTitle>
					<p class="text-xs text-muted-foreground">Annualized growth</p>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Profit Factor</CardDescription>
					<CardTitle class="text-2xl tabular-nums {hasTrades ? colorFor(scoped.tradeStats.profitFactor === Infinity ? null : scoped.tradeStats.profitFactor - 1) : 'text-muted-foreground'}">
						{hasTrades ? ratio(scoped.tradeStats.profitFactor) : '—'}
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

		<!-- Watchlist movers (stocks you track) -->
		<ChartWatchlistBars
			symbols={watchSymbols}
			quotes={watchQuotes.data ?? {}}
			loading={watchlist.isPending || watchQuotes.isPending}
		/>

		<!-- Benchmark-relative + trade stats -->
		<div class="grid gap-4 lg:grid-cols-2">
			<Card>
				<CardHeader class="pb-2">
					<CardTitle>Benchmark Comparison</CardTitle>
					<CardDescription>vs SPY over {rangeLabel}</CardDescription>
				</CardHeader>
				<CardContent class="pt-0">
					<dl class="grid grid-cols-3 gap-2 text-sm">
						<div>
							<dt class="text-xs text-muted-foreground">Portfolio</dt>
							<dd class="font-medium tabular-nums {hasReturn ? colorFor(scoped.totalReturnPct) : 'text-muted-foreground'}">
								{hasReturn ? signedPct(scoped.totalReturnPct) : '—'}
							</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">SPY</dt>
							<dd class="font-medium tabular-nums {scoped.benchmarkReturn === null ? 'text-muted-foreground' : colorFor(scoped.benchmarkReturn)}">
								{signedPct(scoped.benchmarkReturn)}
							</dd>
						</div>
						<div>
							<dt class="text-xs text-muted-foreground">Alpha</dt>
							<dd class="font-medium tabular-nums {scoped.alpha === null ? 'text-muted-foreground' : colorFor(scoped.alpha)}">
								{signedPct(scoped.alpha)}
							</dd>
						</div>
					</dl>
				</CardContent>
			</Card>

			<Card>
				<CardHeader class="pb-2">
					<CardTitle>Trade Statistics</CardTitle>
					<CardDescription>
						{hasTrades
							? `From ${scoped.tradeStats.totalTrades} closed trade${scoped.tradeStats.totalTrades === 1 ? '' : 's'}`
							: 'No closed trades in this range'}
					</CardDescription>
				</CardHeader>
				<CardContent class="pt-0">
					{#if hasTrades}
						<dl class="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
							<div>
								<dt class="text-xs text-muted-foreground">Avg Win</dt>
								<dd class="font-medium text-emerald-500 tabular-nums">{currency(scoped.tradeStats.avgWin)}</dd>
							</div>
							<div>
								<dt class="text-xs text-muted-foreground">Avg Loss</dt>
								<dd class="font-medium text-red-500 tabular-nums">{currency(scoped.tradeStats.avgLoss)}</dd>
							</div>
							<div>
								<dt class="text-xs text-muted-foreground">Expectancy</dt>
								<dd class="font-medium tabular-nums {colorFor(scoped.tradeStats.expectancy)}">{currency(scoped.tradeStats.expectancy)}</dd>
							</div>
							<div>
								<dt class="text-xs text-muted-foreground">Best Trade</dt>
								<dd class="font-medium text-emerald-500 tabular-nums">{currency(scoped.tradeStats.bestTrade)}</dd>
							</div>
							<div>
								<dt class="text-xs text-muted-foreground">Worst Trade</dt>
								<dd class="font-medium text-red-500 tabular-nums">{currency(scoped.tradeStats.worstTrade)}</dd>
							</div>
							<div>
								<dt class="text-xs text-muted-foreground">Net P&amp;L</dt>
								<dd class="font-medium tabular-nums {colorFor(scoped.tradeStats.totalPnl)}">{currency(scoped.tradeStats.totalPnl)}</dd>
							</div>
						</dl>
					{:else}
						<p class="py-4 text-center text-sm text-muted-foreground">
							Close a trade to see win rate, profit factor, and expectancy.
						</p>
					{/if}
				</CardContent>
			</Card>
		</div>
	{/if}
</div>
