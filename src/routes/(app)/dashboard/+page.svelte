<script lang="ts">
	import RecommendationsRadial from '$lib/charts/RecommendationsRadial.svelte';
	import ChartAllocationDonut from '$lib/charts/ChartAllocationDonut.svelte';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import HoldingsTable from '$lib/components/HoldingsTable.svelte';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import ShimmerPreload from '$lib/components/ShimmerPreload.svelte';
	import NewsList from '$lib/components/NewsList.svelte';
	import SymbolSearch from '$lib/components/SymbolSearch.svelte';
	import SectorPerformance from '$lib/components/SectorPerformance.svelte';
	import BreakingNewsBanner from '$lib/components/BreakingNewsBanner.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { usePortfolioWithQuotes, type Holding } from '$lib/queries/portfolio.svelte';
	import { createQuery, useHydrate } from '@tanstack/svelte-query';
	import { marketNewsQueryOptions } from '$lib/queries/news';
	import { getQueryClient } from '$lib/queries/query-client';
	import { historyQueryOptions } from '$lib/queries/history';
	import { lang, locale, t } from '$lib/i18n';
	import { useFxRates, useDisplayCurrency, convertUsd } from '$lib/fx/fx.svelte';
	import ExportButton from '$lib/components/ExportButton.svelte';
	import { toCsv, downloadCsv, type CsvColumn } from '$lib/export/csv';
	import { useSubscription } from '$lib/queries/subscription.svelte';
	import { isMarketOpen } from '$lib/market-hours';
	import { hasReloadedOnce, reloadOnce } from '$lib/one-shot-reload';
	import { untrack } from 'svelte';

	const auth = useAuth();
	const portfolio = usePortfolioWithQuotes();
	const subscription = useSubscription();
	// Export CSV is a premium+ feature (client-side gate; server data is user-scoped).
	const canExport = $derived(
		subscription.data?.status === 'premium' || subscription.data?.status === 'investor'
	);
	let { data } = $props();
	untrack(() => useHydrate(data.queryClientState));
	// Limit 50: SHARED key with BreakingNewsBanner (one fetch/poll for both)
	// — the card renders the first 6 below.
	const newsQuery = createQuery(() => marketNewsQueryOptions(50));

	// Background-prefetch the largest holding's candle history so navigating
	// to that stock page is instant (data already in the TanStack cache).
	let prefetchedHistory = false;
	$effect(() => {
		if (prefetchedHistory) return;
		const top = portfolio.holdings[0];
		if (top?.symbol) {
			prefetchedHistory = true;
			getQueryClient().prefetchQuery(historyQueryOptions(top.symbol, '1y'));
		}
	});

	let selectedSymbol = $state('AAPL');
	let userPicked = $state(false);

	// US session status for the header chip — null until mount (no SSR text
	// mismatch), re-evaluated every 60s so the chip flips at open/close.
	let marketStatus = $state<boolean | null>(null);
	$effect(() => {
		marketStatus = isMarketOpen();
		const timer = setInterval(() => (marketStatus = isMarketOpen()), 60_000);
		return () => clearInterval(timer);
	});
	const marketChipClass = $derived(
		marketStatus
			? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
			: 'border-border bg-muted text-muted-foreground'
	);
	const marketChipTitle = $derived(
		marketStatus
			? 'US cash session 09:30-16:00 ET — stock prices stream live (crypto is 24/7)'
			: 'Stock prices update at the next US session (21:30-04:00 Bangkok); crypto keeps streaming 24/7'
	);

	// --- First-load quotes guard ---------------------------------------------
	// Signed-in user WITH holdings, but no quote has landed after ~25s (a
	// cold edge + backoff can strand the very first visit on "—" P&L).
	// Offer one-tap recovery: reload the page ONCE (loop-proof, the
	// sso-callback pattern — a reload re-runs SSR embed + the whole cascade
	// warm), then degrade to an in-page retry that resets the breaker.
	const QUOTES_GUARD_MS = 25_000;
	const QUOTES_RELOAD_FLAG = 'vs_quotes_reload';
	let quotesGuardTripped = $state(false);
	let quotesGuardCanReload = $state(false);
	$effect(() => {
		// Quotes landed (or nothing to price) → card stays hidden.
		if (portfolio.quotesLoaded || portfolio.holdings.length === 0) {
			quotesGuardTripped = false;
			return;
		}
		// Timer restarts on any dependency change; the 25s clock only
		// completes while quotes stay missing the whole time.
		const timer = setTimeout(() => {
			if (!portfolio.quotesLoaded) {
				quotesGuardTripped = true;
				quotesGuardCanReload = !hasReloadedOnce(QUOTES_RELOAD_FLAG);
			}
		}, QUOTES_GUARD_MS);
		return () => clearTimeout(timer);
	});

	// Default to the user's largest holding (by position value) once the
	// portfolio loads. Stops overriding after the user manually picks a symbol.
	$effect(() => {
		if (!userPicked && portfolio.holdings.length > 0) {
			const top = [...portfolio.holdings].sort((a, b) => b.value - a.value)[0];
			selectedSymbol = top.symbol;
		}
	});

	// KPI figures render in the user's display currency (Frankfurter/ECB daily
	// reference rates via the Worker). Identity when USD / rates unavailable.
	const fxQuery = useFxRates();
	const { currency: displayCurrency } = useDisplayCurrency();
	const currency = (n: number) =>
		convertUsd(n, displayCurrency, fxQuery.data).toLocaleString(locale($lang), {
			style: 'currency',
			currency: displayCurrency,
			maximumFractionDigits: 2
		});
	const signedPercent = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;

	// --- Allocation (Stocks / ETFs / Crypto) --------------------------------
	// Holdings carry no asset-class field, so classify by symbol: `-USD`
	// suffix (Yahoo convention) → crypto, a curated ETF list → ETFs, else
	// stock. Mirrors the landing page's "01 Watch" allocation panel.
	const ETF_SYMBOLS = new Set([
		'VOO', 'SPY', 'QQQ', 'VTI', 'VEA', 'VWO', 'IWM', 'EFA', 'AGG', 'BND',
		'VT', 'VXUS', 'SCHD', 'VO', 'IVV', 'IWB', 'IJR', 'VUG', 'VTV', 'ARKK',
		'XLF', 'XLE', 'XLK', 'XLV', 'GLD', 'SLV'
	]);

	function classifyAsset(symbol: string): 'Stocks' | 'ETFs' | 'Crypto' {
		const s = symbol.toUpperCase();
		if (s.endsWith('-USD')) return 'Crypto';
		if (ETF_SYMBOLS.has(s)) return 'ETFs';
		return 'Stocks';
	}

	const allocationSlices = $derived.by(() => {
		const totals: Record<'Stocks' | 'ETFs' | 'Crypto', number> = { Stocks: 0, ETFs: 0, Crypto: 0 };
		for (const h of portfolio.holdings) totals[classifyAsset(h.symbol)] += h.value;
		const total = Object.values(totals).reduce((a, b) => a + b, 0);
		if (total <= 0) return [];
		return (Object.entries(totals) as ['Stocks' | 'ETFs' | 'Crypto', number][])
			.filter(([, v]) => v > 0)
			.map(([label, v]) => ({ label, weight: (v / total) * 100 }));
	});

	function exportHoldingsCsv(): void {
		// Columns mirror HoldingsTable exactly (same labels, same fields) so
		// the CSV always matches what's on screen — the old export lacked
		// "Today's P&L" and labeled unrealizedPnl differently, which read as
		// "the CSV doesn't match my app".
		const cols: CsvColumn<Holding>[] = [
			{ header: 'Symbol', value: (h) => h.symbol },
			{ header: 'Name', value: (h) => h.name },
			{ header: 'Shares', value: (h) => h.shares },
			{ header: 'Price', value: (h) => h.price.toFixed(2) },
			{ header: 'Change %', value: (h) => `${h.changePercent.toFixed(2)}` },
			{ header: "Today's P&L", value: (h) => h.todayPnl.toFixed(2) },
			{ header: 'Value', value: (h) => h.value.toFixed(2) },
			{ header: 'Cost Basis', value: (h) => h.costBasis.toFixed(2) },
			{ header: 'Total P&L', value: (h) => h.unrealizedPnl.toFixed(2) },
			{ header: 'Total P&L %', value: (h) => h.unrealizedPnlPercent.toFixed(2) }
		];
		downloadCsv(`valphasignet-holdings-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(portfolio.holdings, cols));
	}
</script>
<svelte:head>
	<title>{$t('page.dashboard.title')} — ValphaSignet</title>
</svelte:head>
<div class="space-y-6">
	<!-- Breaking news banner (high-impact headlines only) -->
	<BreakingNewsBanner />

	<!-- Live prices paused (circuit breaker / token mint / provider failure).
	     Previously these froze prices silently until a manual reload. Manual
	     Retry resets the breaker + refetches (an open circuit makes a plain
	     refetch throw CircuitOpenError → silent no-op). -->
	{#if portfolio.quotesError}
		<div
			class="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-600 dark:text-amber-400"
			role="status"
		>
			<span class="inline-block size-2 shrink-0 animate-pulse rounded-full bg-amber-500"></span>
			<span>
				Live prices paused — reconnecting automatically. Data shown may be stale
				(<span class="opacity-70">{portfolio.quotesError}</span>).
			</span>
			<Button variant="outline" size="sm" class="ml-auto shrink-0" onclick={() => void portfolio.retryQuotes()}>
				Retry
			</Button>
		</div>
	{/if}

	<!-- First-load recovery: holdings exist but NO quote ever arrived (~25s).
	     Reload once (loop-proof sessionStorage guard), then in-page Retry. -->
	{#if quotesGuardTripped && !portfolio.quotesLoaded}
		<div
			class="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-600 dark:text-amber-400"
			role="alert"
		>
			<span class="inline-block size-2 shrink-0 animate-pulse rounded-full bg-amber-500"></span>
			<span>
				Live prices didn't load. Check your connection, then retry — or reload the page once.
			</span>
			<div class="ml-auto flex shrink-0 gap-2">
				<Button variant="outline" size="sm" onclick={() => void portfolio.retryQuotes()}>
					Retry
				</Button>
				{#if quotesGuardCanReload}
					<Button variant="outline" size="sm" onclick={() => reloadOnce(QUOTES_RELOAD_FLAG)}>
						Reload page
					</Button>
				{/if}
			</div>
		</div>
	{/if}

	<!-- Portfolio fetch failed outright: keep the page OPEN (shell renders
	     below with dashes + retry), never swap the dashboard for a dead-end
	     error card. Retry re-runs both queries; banner clears on success. -->
	{#if portfolio.error && !portfolio.loading}
		<div
			class="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-600 dark:text-red-400"
			role="alert"
		>
			<span>
				Couldn't load portfolio data ({portfolio.error}) — values shown may be incomplete.
			</span>
			<Button variant="outline" size="sm" class="ml-auto shrink-0" onclick={() => void portfolio.refetch()}>
				Retry
			</Button>
		</div>
	{/if}

	<!-- Server-side wallet/positions read partially failed: cash/positions may
	     be zero-by-default, not truth. Retry re-runs the (cached-success) query
	     and clears the flag once the DB read succeeds. -->
	{#if portfolio.degraded && !portfolio.loading}
		<div
			class="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-600 dark:text-red-400"
			role="alert"
		>
			<span>
				Some portfolio data couldn't be read — balances shown may be incomplete.
			</span>
			<Button variant="outline" size="sm" class="ml-auto shrink-0" onclick={() => void portfolio.refetch()}>
				Retry
			</Button>
		</div>
	{/if}

	<!-- Header -->
	<div class="flex items-center justify-between">
		<div>
			<h1 class="text-2xl font-semibold">{$t('page.dashboard.title')}</h1>
			<p class="text-sm text-muted-foreground">{$t('page.dashboard.subtitle')}</p>
		</div>
		<!-- US session status: stock prices only move 09:30–16:00 ET (the stock
		     WS is gated off-market by design) — without this chip, static
		     off-hours prices read as a broken feed (2026-09-25 report). null
		     until mounted so SSR text never mismatches hydration. -->
		{#if marketStatus !== null}
			<span
				class="inline-flex items-center gap-1.5 self-center rounded-full border px-2.5 py-1 text-xs font-medium {marketChipClass}"
				title={marketChipTitle}
			>
				<span
					class="inline-block size-1.5 rounded-full {marketStatus ? 'bg-emerald-500' : 'bg-muted-foreground/60'}"
				></span>
				US market {marketStatus ? 'open' : 'closed'}
			</span>
		{/if}
	</div>

	<!-- Auth gate: ClerkProvider is loading -->
	{#if !auth.isLoaded}
		<Skeleton class="h-24 w-full" />
	{:else if !auth.isSignedIn}
		<Card>
			<CardHeader>
				<CardTitle>Sign in</CardTitle>
				<CardDescription>Sign in to view your portfolio.</CardDescription>
			</CardHeader>
		</Card>
	{:else if portfolio.loading}
		<ShimmerPreload label="Loading dashboard" cards={4} cardsClass="md:grid-cols-4" hero heroClass="h-64" />
	{:else}
		{#if portfolio.quotesError}
			<p class="text-sm text-muted-foreground">
				Live prices unavailable ({portfolio.quotesError}). Showing last-known values.
			</p>
		{/if}
		<!-- Summary cards -->
		<div class="grid gap-4 md:grid-cols-4">
		<Card>
			<CardHeader class="pb-2">
				<CardDescription>Cash + open P&amp;L</CardDescription>
				<CardTitle class="text-2xl">{portfolio.error ? '—' : currency(portfolio.totalValue)}</CardTitle>
			</CardHeader>
		</Card>
		<Card>
			<CardHeader class="pb-2">
				<CardDescription>Today's change</CardDescription>
				<CardTitle
					class="text-2xl {portfolio.quotesLoaded && portfolio.totalChange >= 0 ? 'text-emerald-500' : portfolio.quotesLoaded ? 'text-red-500' : 'text-muted-foreground'}"
				>
					{#if portfolio.quotesLoaded}
						{signedPercent(portfolio.todayChangePercent)}
					{:else}
						—
					{/if}
				</CardTitle>
			<p class="text-xs text-muted-foreground tabular-nums">
				{portfolio.error
				? '—'
				: portfolio.quotesLoaded
					? `${currency(portfolio.totalChange)} today`
					: portfolio.quotesError
						? 'Live prices paused — retrying' /* error, not loading: the amber banner above carries the reason; this line must not claim "loading" forever */
						: portfolio.holdings.length === 0
							? 'Prices load once you add a position' /* 0 positions + no cached quotes = nothing to fetch — the old "Loading live prices…" read as a hang */
							: 'Loading live prices…'}
			</p>
			</CardHeader>
		</Card>
			<Card>
				<CardHeader class="pb-2">
				<CardDescription>Cost basis</CardDescription>
				<CardTitle class="text-2xl">{portfolio.error ? '—' : currency(portfolio.totalCost)}</CardTitle>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
				<CardDescription>Cash</CardDescription>
				<CardTitle class="text-2xl">{portfolio.error ? '—' : currency(portfolio.cash)}</CardTitle>
				</CardHeader>
			</Card>
		</div>

		<!-- Allocation (landing 01 Watch parity) -->
		{#if allocationSlices.length > 0}
			<Card class="transition-shadow hover:shadow-md">
				<CardHeader>
					<CardTitle>Allocation</CardTitle>
					<CardDescription>Stocks, ETFs and crypto — treated as the same kind of row</CardDescription>
				</CardHeader>
				<CardContent>
					<ChartAllocationDonut
						slices={allocationSlices}
						centerValue={currency(portfolio.holdingsValue)}
						centerLabel="invested"
						height={220}
					/>
				</CardContent>
			</Card>
		{/if}

		<!-- Holdings -->
		<Card>
			<CardHeader>
				<div class="flex items-center justify-between">
				<div>
					<div class="flex items-center gap-2">
						<CardTitle>Holdings</CardTitle>
						{#if portfolio.liveStatus === 'open'}
							<span class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-500">
								<span class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500"></span>
								Live
							</span>
						{/if}
					</div>
					<CardDescription>
						{portfolio.holdings.length} position{portfolio.holdings.length === 1 ? '' : 's'}
					</CardDescription>
				</div>
					{#if canExport}
					<ExportButton label="Export CSV" disabled={portfolio.holdings.length === 0} onclick={exportHoldingsCsv} />
				{/if}
				</div>
			</CardHeader>
			<CardContent>
				{#if portfolio.error}
				<p class="py-6 text-center text-sm text-muted-foreground">
					Positions unavailable — retry above.
				</p>
			{:else if portfolio.holdings.length === 0}
					<p class="py-6 text-center text-sm text-muted-foreground">
						No positions yet. Add one from the Wallet page.
					</p>
				{:else}
					<HoldingsTable holdings={portfolio.holdings} getLivePrice={(sym) => portfolio.livePrices[sym] ?? portfolio.quotes.data?.[sym]?.price} quotesLoaded={portfolio.quotesLoaded} staleSymbols={portfolio.staleSymbols} />
				{/if}
			</CardContent>
		</Card>
	{/if}

	<!-- Analyst Recommendations (left) | Sector Performance (right) -->
	<div class="grid gap-4 lg:grid-cols-2">
		<!-- Analyst Recommendations -->
		<Card>
			<CardHeader>
				<CardTitle>Analyst Recommendations</CardTitle>
				<CardDescription>Latest ratings from Finnhub for {selectedSymbol}</CardDescription>
			</CardHeader>
			<CardContent>
				<div class="mx-auto mb-4 max-w-sm">
					<SymbolSearch onselect={(r) => { userPicked = true; selectedSymbol = r.symbol; }} />
				</div>
				<RecommendationsRadial symbol={selectedSymbol} height={300} />
			</CardContent>
		</Card>

		<!-- Sector Performance -->
		<SectorPerformance />
	</div>

	<!-- Market News -->
	<Card>
		<CardHeader>
			<CardTitle>Market News</CardTitle>
			<CardDescription>Latest headlines from Yahoo Finance and Finnhub</CardDescription>
		</CardHeader>
		<CardContent>
			<NewsList items={(newsQuery.data ?? []).slice(0, 6)} loading={newsQuery.isPending} error={newsQuery.isError} onRetry={() => newsQuery.refetch()} />
		</CardContent>
	</Card>
</div>
