<script lang="ts">
	import { createQuery, useHydrate } from '@tanstack/svelte-query';
	import { untrack, onMount } from 'svelte';
	import { browser } from '$app/environment';
	import { flip } from 'svelte/animate';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useQuotes, type Quote } from '$lib/queries/portfolio.svelte';
	import { useLiveQuotes } from '$lib/live/use-live-quotes.svelte';
	import { useWatchlist, useWatchlistMutations } from '$lib/queries/watchlist.svelte';
	import { useSubscription } from '$lib/queries/subscription.svelte';
	import UpgradePrompt from '$lib/components/UpgradePrompt.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { limitToast, limitOr } from '$lib/limit-utils';
	import { sparklinesQueryOptions } from '$lib/queries/sparklines';
	import SymbolSearch from '$lib/components/SymbolSearch.svelte';
	import Sparkline from '$lib/components/Sparkline.svelte';
	import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { defineChart, areaY, d3Curve } from '@tanstack/charts';
	import { Chart as ChartTanStack } from '@tanstack/charts/svelte';
	import { tooltip } from '@tanstack/charts/tooltip';
	import { scaleLinear } from '@tanstack/charts/scales/linear';
	import { resolveCssVar } from '$lib/charts/theme-colors.svelte';
	import { scaleUtc } from 'd3-scale';
	import { curveCatmullRom } from 'd3-shape';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import type { OHLCVCandle } from '$lib/queries/history';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import StockLogo from '$lib/components/StockLogo.svelte';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import { lang, locale, t } from '$lib/i18n';

	let { data } = $props();
	untrack(() => useHydrate(data.queryClientState));

	const auth = useAuth();
	const watchlist = useWatchlist();
	const mutations = useWatchlistMutations();
	const subscription = useSubscription();

	const items = $derived(watchlist.data ?? []);
	const symbols = $derived(items.map((r) => r.symbol));

	// Tier gate: null limit = unlimited (investor). Suppressed while the
	// subscription query is pending/errored — the free fallback must
	// never gate a paid tier mid-load ("Plan limit reached" flash).
	const tierReady = $derived(!subscription.isPending && !subscription.isError);
	const watchLimit = $derived(limitOr(subscription.data?.limits?.watchlist, 3));
	const atWatchLimit = $derived(
		tierReady && watchLimit !== null && items.length >= watchLimit
	);

	function addToWatchlist(symbol: string, name?: string | null): void {
		if (atWatchLimit) {
			limitToast(`Your plan allows up to ${watchLimit} watchlist items. Upgrade for more.`);
			return;
		}
		// Errors + limit rejections surface via the shared mutation's toasts.
		mutations.add(symbol, name);
	}

	// Destructive remove requires explicit confirmation.
	let removeOpen = $state(false);
	let removeTarget = $state<string | null>(null);
	let removing = $state(false);

	function askRemove(symbol: string): void {
		removeTarget = symbol;
		removeOpen = true;
	}

	async function confirmRemove(): Promise<void> {
		if (!removeTarget) return;
		removing = true;
		await mutations.remove(removeTarget);
		removing = false;
		removeOpen = false;
		removeTarget = null;
	}

	const quotes = useQuotes(() => symbols);
	// Real-time overlay: WS ticks (stocks in-session, crypto 24/7 via the
	// Coinbase bridge) merge OVER the polled quotes — priority per row:
	// live tick → poll quote → SSR-embedded (initialData from +page.server).
	const live = useLiveQuotes(() => symbols);
	const spark24h = createQuery(() => sparklinesQueryOptions(symbols, 24));

	type SortKey = 'manual' | 'symbol' | 'price' | 'changePercent';
	let sortKey = $state<SortKey>('manual');
	let sortDir = $state<'asc' | 'desc'>('asc');
	let selectedSymbol = $state<string | null>(null);
	let noteDrafts = $state<Record<string, string>>({});

	// The 6-month price chart (layerchart) measures DOM geometry — render it
	// client-side only; SSR paints the skeleton below. Everything else on the
	// page server-renders. `browser` (not onMount) so the chart renders in the
	// FIRST hydration pass when data is cached — an onMount tick meant every
	// SPA nav flashed a skeleton even with warm cache.
	let chartMounted = $state(browser);
	onMount(() => {
		chartMounted = true;
	});

	const ranked = $derived(
		[...items]
			.map((it) => ({ it, q: quotes.data?.[it.symbol] }))
			.filter((x) => x.q)
			.sort((a, b) => (b.q!.changePercent ?? -Infinity) - (a.q!.changePercent ?? -Infinity))
	);
	const topGainer = $derived(ranked[0]?.it.symbol ?? null);
	const topLoser = $derived(ranked[ranked.length - 1]?.it.symbol ?? null);
	const advancers = $derived(ranked.filter((x) => (x.q!.changePercent ?? 0) >= 0).length);
	const decliners = $derived(ranked.length - advancers);

	$effect(() => {
		if (!selectedSymbol && topGainer) selectedSymbol = topGainer;
	});

	const sortedItems = $derived.by(() => {
		if (sortKey === 'manual') return items;
		const arr = [...items];
		arr.sort((a, b) => {
			let cmp = 0;
			if (sortKey === 'symbol') cmp = a.symbol.localeCompare(b.symbol);
			else if (sortKey === 'price')
				cmp = (quotes.data?.[a.symbol]?.price ?? 0) - (quotes.data?.[b.symbol]?.price ?? 0);
			else if (sortKey === 'changePercent')
				cmp =
					(quotes.data?.[a.symbol]?.changePercent ?? 0) -
					(quotes.data?.[b.symbol]?.changePercent ?? 0);
			return sortDir === 'asc' ? cmp : -cmp;
		});
		return arr;
	});

	// 1-year daily history (Yahoo, NaN-filtered at /api/yf/history), aggregated
	// to weekly points below for smoother area-chart waves. Same 1y range as the
	// warm cron + stock page, so the gateway L2 cache is shared across pages.
	const selSym = $derived(selectedSymbol ?? '');
	const index6m = createQuery(() => ({
		queryKey: ['history', '1y-index', [...symbols].sort()] as const,
		queryFn: async (): Promise<Record<string, OHLCVCandle[]>> => {
			const entries = await Promise.all(
				symbols.map(async (s): Promise<[string, OHLCVCandle[]]> => {
					const res = await fetch(`/api/yf/history?symbol=${encodeURIComponent(s)}&range=1y&interval=1d`, { signal: AbortSignal.timeout(10_000) });
					if (!res.ok) return [s, []];
					const json: unknown = await res.json();
					return [s, Array.isArray(json) ? (json as OHLCVCandle[]) : []];
				})
			);
			return Object.fromEntries(entries);
		},
		enabled: symbols.length > 0,
		staleTime: 5 * 60_000,
		retry: 1
	}));

	/** Monday-00:00-UTC start of the week containing `d` (ISO-week bucket key). */
	function startOfWeekUtc(d: Date): Date {
		const day = d.getUTCDay(); // 0=Sun..6=Sat
		const diff = day === 0 ? -6 : 1 - day; // shift back to Monday
		const s = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
		s.setUTCDate(s.getUTCDate() + diff);
		return s;
	}

	/** Collapse daily candles to one point per ISO week (last close in the week
	 *  wins), returning Date-keyed points so the AreaChart uses a true time
	 *  (scaleUtc) axis. ~52 weekly points over 1Y read as a smooth wave without
	 *  the noise of raw daily prints. */
	function toWeekly(candles: OHLCVCandle[]): { date: Date; price: number }[] {
		const byWeek = new Map<number, number>();
		for (const c of [...candles].sort((a, b) => a.date.localeCompare(b.date))) {
			const d = new Date(c.date);
			if (Number.isNaN(d.getTime()) || !Number.isFinite(c.close)) continue;
			byWeek.set(startOfWeekUtc(d).getTime(), c.close); // last wins
		}
		return [...byWeek.entries()]
			.sort(([a], [b]) => a - b)
			.map(([ms, v]) => ({ date: new Date(ms), price: v }));
	}

	/** Weekly average index: rebase each symbol to 100 at its first candle, then
	 *  average across symbols per week. Date-keyed for a time-proportional axis. */
	function buildWeeklyIndex(data: Record<string, OHLCVCandle[]> | undefined): { date: Date; index: number }[] {
		if (!data) return [];
		const weekMap = new Map<number, number[]>();
		for (const s of symbols) {
			const series = data[s];
			if (!series || series.length < 2) continue;
			const sorted = [...series].sort((a, b) => a.date.localeCompare(b.date));
			const first = sorted[0].close || 1;
			const perWeek = new Map<number, number>();
			for (const c of sorted) {
				const d = new Date(c.date);
				if (Number.isNaN(d.getTime())) continue;
				perWeek.set(startOfWeekUtc(d).getTime(), (c.close / first) * 100);
			}
			for (const [k, v] of perWeek) {
				const bucket = weekMap.get(k) ?? [];
				bucket.push(v);
				weekMap.set(k, bucket);
			}
		}
		return [...weekMap.entries()]
			.sort(([a], [b]) => a - b)
			.map(([ms, vals]) => ({
				date: new Date(ms),
				index: vals.reduce((a, b) => a + b, 0) / vals.length
			}));
	}

	const selected6m = $derived(toWeekly(index6m.data?.[selSym] ?? []));
	const selected6mFlat = $derived(
		selected6m.length >= 2 && selected6m.every((p) => p.price === selected6m[0].price)
	);
	const indexSeries = $derived(buildWeeklyIndex(index6m.data));
	const indexSeriesFlat = $derived(
		indexSeries.length >= 2 && indexSeries.every((p) => p.index === indexSeries[0].index)
	);

	// Seed note drafts for symbols as they appear, MERGE instead of replace:
	// a full rebuild would wipe in-progress typing whenever TanStack Query's
	// refetch returns a changed array (refocus, another tab's mutation).
	// - new symbol → seed from its saved notes
	// - existing symbol → keep the user's draft (it syncs on save)
	// - removed symbol → drop its stale draft
	// The prior drafts are read via untrack: this effect owns noteDrafts, so
	// tracking it would re-trigger the effect on its own write (infinite loop).
	$effect(() => {
		const drafts = untrack(() => noteDrafts);
		const next: Record<string, string> = {};
		for (const it of items) next[it.symbol] = drafts[it.symbol] ?? it.notes ?? '';
		noteDrafts = next;
	});

	/** Live-overlay price: WS tick wins over the polled quote (per-row
	 *  freshness priority), falling back to the poll/SSR value. */
	function livePrice(symbol: string, polled?: number): number | undefined {
		const tick = live.prices[symbol];
		return typeof tick === 'number' ? tick : polled;
	}

	function fmtPrice(v?: number): string {
		return v == null
			? '—'
			: '$' + v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	}
	function fmtPct(v?: number): string {
		return v == null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
	}
	function fmtMonth(v: unknown): string {
		return v instanceof Date ? v.toLocaleDateString(locale($lang), { month: 'short', day: 'numeric' }) : String(v);
	}
	function rangePct(q?: Quote): number {
		if (!q || !q.high || !q.low || q.high === q.low) return 50;
		return Math.max(0, Math.min(100, ((q.price - q.low) / (q.high - q.low)) * 100));
	}

	function setSort(k: SortKey) {
		if (sortKey === k) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
		else {
			sortKey = k;
			sortDir = 'asc';
		}
	}
	function move(index: number, dir: -1 | 1) {
		const target = index + dir;
		if (target < 0 || target >= items.length) return;
		const order = [...items];
		const [moved] = order.splice(index, 1);
		order.splice(target, 0, moved);
		mutations.reorder(order.map((r) => r.symbol));
	}
	function saveNote(symbol: string) {
		mutations.setNote(symbol, noteDrafts[symbol] ?? '');
	}

	// --- TanStack area definitions (selected symbol + watchlist average) ----
	// Replaces the layerchart AreaChart pair. SVG fills can't resolve CSS
	// vars, so stroke/fill resolve from the scoped container; the gradient
	// becomes a flat translucent fill (parity: fillOpacity 0.4, Catmull-Rom).
	let chartHost = $state<HTMLDivElement | null>(null);
	const priceColor = $derived.by(() => {
		void chartHost;
		return resolveCssVar('--chart-1', '#10b981', chartHost);
	});
	const indexColor = $derived.by(() => {
		void chartHost;
		return resolveCssVar('--chart-2', '#f59e0b', chartHost);
	});

	const selectedDef = $derived(
		defineChart({
			marks: [
				areaY(selected6m, {
					id: 'price',
					x: 'date',
					y: 'price',
					key: (d: { date: Date; price: number }) => d.date.getTime(),
					curve: d3Curve(curveCatmullRom),
					stroke: priceColor,
					fill: priceColor,
					fillOpacity: 0.4
				})
			],
			x: { scale: scaleUtc, nice: true, format: fmtMonth },
			y: { scale: scaleLinear, format: () => '' },
			tooltip
		})
	);

	const indexDef = $derived(
		defineChart({
			marks: [
				areaY(indexSeries, {
					id: 'index',
					x: 'date',
					y: 'index',
					key: (d: { date: Date; index: number }) => d.date.getTime(),
					curve: d3Curve(curveCatmullRom),
					stroke: indexColor,
					fill: indexColor,
					fillOpacity: 0.4
				})
			],
			x: { scale: scaleUtc, nice: true, format: fmtMonth },
			y: { scale: scaleLinear, format: () => '' },
			tooltip
		})
	);
</script>
<svelte:head>
	<title>{$t('page.watchlist.title')} — ValphaSignet</title>
</svelte:head>
<div class="space-y-6">
	<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<div>
			<h1 class="text-2xl font-semibold">{$t('page.watchlist.title')}</h1>
			<p class="text-sm text-muted-foreground">
				{$t('page.watchlist.subtitle')}
			</p>
		</div>
		{#if auth.isSignedIn}
			<div class="w-full max-w-md">
				<SymbolSearch
					onselect={(r) => addToWatchlist(r.symbol, r.name)}
					placeholder="Search symbol to track (e.g. AAPL, Tesla)…"
				/>
			</div>
		{/if}
	</div>

	{#if atWatchLimit}
		<UpgradePrompt message={`Your plan allows up to ${watchLimit} watchlist items. Remove one or upgrade for more.`} />
	{/if}

	{#if !auth.isLoaded}
		<Skeleton class="h-24 w-full" />
	{:else if !auth.isSignedIn}
		<Card>
			<CardHeader>
				<CardTitle>Sign in</CardTitle>
				<CardDescription>Sign in to track stocks.</CardDescription>
			</CardHeader>
		</Card>
	{:else}
		{#if items.length > 0}
			<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
				<div use:motionReveal={{ delay: 0 }}>
					<Card class="h-full">
						<CardHeader class="pb-2">
							<CardDescription>Tracked</CardDescription>
							<CardTitle class="text-2xl">{items.length}</CardTitle>
						</CardHeader>
					</Card>
				</div>
				<div use:motionReveal={{ delay: 80 }}>
					<Card class="h-full">
						<CardHeader class="pb-2">
							<CardDescription>Advancers / Decliners</CardDescription>
							<CardTitle class="text-2xl">
								<span class="text-chart-1">{advancers}</span>
								<span class="text-muted-foreground"> / </span>
								<span class="text-chart-5">{decliners}</span>
							</CardTitle>
						</CardHeader>
					</Card>
				</div>
				<div use:motionReveal={{ delay: 160 }}>
					<Card class="h-full">
						<CardHeader class="pb-2">
							<CardDescription>Top gainer</CardDescription>
							<CardTitle class="flex items-center gap-2 text-2xl">
								{#if topGainer}
									<StockLogo symbol={topGainer} size="sm" />
									<button type="button" class="hover:underline" onclick={() => (selectedSymbol = topGainer)}>
										{topGainer}
									</button>
									<span class="text-chart-1 text-sm font-medium">
										{fmtPct(quotes.data?.[topGainer]?.changePercent)}
									</span>
								{:else}
									—
								{/if}
							</CardTitle>
						</CardHeader>
					</Card>
				</div>
				<div use:motionReveal={{ delay: 240 }}>
					<Card class="h-full">
						<CardHeader class="pb-2">
							<CardDescription>Top loser</CardDescription>
							<CardTitle class="flex items-center gap-2 text-2xl">
								{#if topLoser}
									<StockLogo symbol={topLoser} size="sm" />
									<button type="button" class="hover:underline" onclick={() => (selectedSymbol = topLoser)}>
										{topLoser}
									</button>
									<span class="text-chart-5 text-sm font-medium">
										{fmtPct(quotes.data?.[topLoser]?.changePercent)}
									</span>
								{:else}
									—
								{/if}
							</CardTitle>
						</CardHeader>
					</Card>
				</div>
			</div>

			<div class="grid gap-4 lg:grid-cols-2">
				<Card>
					<CardHeader>
					<CardTitle class="flex items-center gap-2">
						{selectedSymbol ?? '—'}
						<span class="text-sm font-normal text-muted-foreground">1Y</span>
					</CardTitle>
				</CardHeader>
				<CardContent>
				{#if !chartMounted}
					<Skeleton class="h-[200px] w-full" />
				{:else if selected6m.length < 2 || selected6mFlat}
					<div class="flex h-[200px] items-center justify-center text-center text-sm text-muted-foreground">
						Not enough price history yet for {selectedSymbol ?? 'this symbol'}.
					</div>
					{:else}
					<div bind:this={chartHost} class="aspect-auto h-[200px] w-full">
						<ChartTanStack definition={selectedDef} height={200} ariaLabel="Selected symbol price history" />
					</div>
				{/if}
					</CardContent>
					<CardFooter>
						<div class="flex items-center gap-2 text-sm leading-none font-medium">
							{#if (quotes.data?.[selectedSymbol ?? '']?.changePercent ?? 0) >= 0}
								<TrendingUp class="size-4 text-chart-1" />
							{:else}
								<TrendingDown class="size-4 text-chart-5" />
							{/if}
							{fmtPct(quotes.data?.[selectedSymbol ?? '']?.changePercent)} today
						</div>
					</CardFooter>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>Watchlist average</CardTitle>
						<CardDescription>Average of your watchlist · 1Y</CardDescription>
					</CardHeader>
					<CardContent>
					{#if indexSeries.length < 2 || indexSeriesFlat}
						<div class="flex h-[200px] items-center justify-center text-center text-sm text-muted-foreground">
							Not enough price history yet.
						</div>
						{:else}
						<div class="aspect-auto h-[200px] w-full">
							<ChartTanStack definition={indexDef} height={200} ariaLabel="Watchlist average index" />
						</div>
					{/if}
					</CardContent>
				</Card>
			</div>
		{/if}

		<Card>
			<CardHeader>
				<CardTitle>Tracked stocks</CardTitle>
				<CardDescription>{items.length} stock{items.length === 1 ? '' : 's'}</CardDescription>
			</CardHeader>
			<CardContent>
				{#if watchlist.isPending}
					<Skeleton class="h-64 w-full" />
				{:else if watchlist.isError}
					<div class="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
						<p>Couldn't load your watchlist.</p>
						<button type="button" class="underline" onclick={() => watchlist.refetch()}>Retry</button>
					</div>
				{:else if items.length === 0}
					<p class="py-10 text-center text-sm text-muted-foreground">
						{$t('page.watchlist.empty')}
					</p>
				{:else}
					<div class="hidden overflow-x-auto md:block">
						<table class="w-full text-sm">
							<thead>
								<tr class="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
									{#if sortKey === 'manual'}<th class="w-10 px-2 py-2"></th>{/if}
									<th class="px-2 py-2">
										<button class="inline-flex items-center gap-1 hover:text-foreground" onclick={() => setSort('symbol')}>
											Symbol
											{#if sortKey === 'symbol'}
												{#if sortDir === 'asc'}<ArrowUp class="size-3" />{:else}<ArrowDown class="size-3" />{/if}
											{/if}
										</button>
									</th>
									<th class="px-2 py-2 text-right">
										<button class="inline-flex items-center gap-1 hover:text-foreground" onclick={() => setSort('price')}>
											Price
											{#if sortKey === 'price'}
												{#if sortDir === 'asc'}<ArrowUp class="size-3" />{:else}<ArrowDown class="size-3" />{/if}
											{/if}
										</button>
									</th>
									<th class="px-2 py-2 text-right">
										<button class="inline-flex items-center gap-1 hover:text-foreground" onclick={() => setSort('changePercent')}>
											Chg %
											{#if sortKey === 'changePercent'}
												{#if sortDir === 'asc'}<ArrowUp class="size-3" />{:else}<ArrowDown class="size-3" />{/if}
											{/if}
										</button>
									</th>
									<th class="px-2 py-2">Day range</th>
									<th class="px-2 py-2 text-center">24h</th>
									<th class="px-2 py-2">Notes</th>
									<th class="w-10 px-2 py-2"></th>
								</tr>
							</thead>
							<tbody>
								{#each sortedItems as item, i (item.symbol)}
									{@const q: Quote | undefined = quotes.data?.[item.symbol]}
									{@const spark = (spark24h.data?.[item.symbol] ?? []).map((p) => p.price)}
									<tr
										animate:flip={{ duration: 200 }}
										class="cursor-pointer border-b last:border-0 hover:bg-accent/40 {selectedSymbol === item.symbol
											? 'bg-accent/60'
											: ''}"
										onclick={() => (selectedSymbol = item.symbol)}
									>
										{#if sortKey === 'manual'}
											<td class="px-2 py-2 align-middle">
												<div class="flex flex-col">
													<button
														type="button"
														class="text-muted-foreground hover:text-foreground disabled:opacity-30"
														disabled={i === 0}
														onclick={(e) => {
															e.stopPropagation();
															move(i, -1);
														}}
														aria-label="Move up"
													>
														<ChevronUp class="h-4 w-4" />
													</button>
													<button
														type="button"
														class="text-muted-foreground hover:text-foreground disabled:opacity-30"
														disabled={i === sortedItems.length - 1}
														onclick={(e) => {
															e.stopPropagation();
															move(i, 1);
														}}
														aria-label="Move down"
													>
														<ChevronDown class="h-4 w-4" />
													</button>
												</div>
											</td>
										{/if}
										<td class="px-2 py-2 align-middle">
										<a href="/stock/{item.symbol}" class="flex items-center gap-2" onclick={(e) => e.stopPropagation()}>
											<StockLogo symbol={item.symbol} size="sm" />
											<span class="min-w-0">
												<span class="font-semibold">{item.symbol}</span>
												<span class="block truncate text-xs text-muted-foreground">
													{item.name ?? item.symbol}
												</span>
											</span>
										</a>
										</td>
										<td class="px-2 py-2 text-right align-middle tabular-nums">
											<span class="inline-flex items-center justify-end gap-1.5">
												{#if typeof live.prices[item.symbol] === 'number'}
													<span
														class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500"
														title="live"
													></span>
												{/if}
												<span
													class="transition-colors duration-300 {live.prices[item.symbol] !== undefined &&
													live.prices[item.symbol] < (q?.price ?? live.prices[item.symbol])
														? 'text-red-500'
														: live.prices[item.symbol] !== undefined &&
																live.prices[item.symbol] > (q?.price ?? live.prices[item.symbol])
															? 'text-emerald-500'
															: ''}"
												>
													{fmtPrice(livePrice(item.symbol, q?.price))}
												</span>
											</span>
											{#if q?._stale && typeof live.prices[item.symbol] !== 'number'}
												<span class="ml-1 align-middle text-[10px] text-muted-foreground">delayed</span>
											{/if}
										</td>
										<td class="px-2 py-2 text-right align-middle tabular-nums">
											<span
												class="inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium {(q?.changePercent ?? 0) >= 0
													? 'bg-chart-1/15 text-chart-1'
													: 'bg-chart-5/15 text-chart-5'}"
											>
												{fmtPct(q?.changePercent)}
											</span>
										</td>
										<td class="px-2 py-2 align-middle">
											<div class="flex items-center gap-2" title={`L ${fmtPrice(q?.low)} · H ${fmtPrice(q?.high)}`}>
												<span class="w-8 text-right text-[10px] tabular-nums text-muted-foreground">{fmtPrice(q?.low)}</span>
												<div class="relative h-1.5 w-20 overflow-hidden rounded-full bg-muted">
													<div
														class="absolute inset-y-0 left-0 rounded-full {(q?.changePercent ?? 0) >= 0 ? 'bg-chart-1' : 'bg-chart-5'}"
														style="width: {rangePct(q)}%"
													></div>
												</div>
												<span class="w-8 text-[10px] tabular-nums text-muted-foreground">{fmtPrice(q?.high)}</span>
											</div>
										</td>
										<td class="px-2 py-2 align-middle">
											<div class="flex justify-center">
												<Sparkline values={spark} />
											</div>
										</td>
										<td class="px-2 py-2 align-middle">
											<Input
												type="text"
												class="h-8 text-xs"
												placeholder="Add a note…"
												value={noteDrafts[item.symbol] ?? ''}
												oninput={(e) => (noteDrafts[item.symbol] = (e.target as HTMLInputElement).value)}
												onblur={() => saveNote(item.symbol)}
												onclick={(e) => e.stopPropagation()}
												onkeydown={(e) => {
													if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
												}}
											/>
										</td>
										<td class="px-2 py-2 align-middle">
											<button
												type="button"
												class="text-muted-foreground hover:text-red-500"
												onclick={(e) => {
													e.stopPropagation();
													askRemove(item.symbol);
												}}
												aria-label="Remove {item.symbol}"
											>
												<Trash2 class="h-4 w-4" />
											</button>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>

					<div class="space-y-3 md:hidden">
						{#each sortedItems as item, i (item.symbol)}
							{@const q: Quote | undefined = quotes.data?.[item.symbol]}
							{@const spark = (spark24h.data?.[item.symbol] ?? []).map((p) => p.price)}
							<div
								animate:flip={{ duration: 200 }}
								class="rounded-lg border p-3 {selectedSymbol === item.symbol ? 'border-primary bg-accent/40' : ''}"
							>
								<div class="flex items-start justify-between gap-2">
								<a href="/stock/{item.symbol}" class="flex items-center gap-2">
									<StockLogo symbol={item.symbol} size="sm" />
									<span class="min-w-0">
										<span class="font-semibold">{item.symbol}</span>
										<span class="block truncate text-xs text-muted-foreground">
											{item.name ?? item.symbol}
										</span>
									</span>
								</a>
									<div class="text-right">
										<div class="flex items-center justify-end gap-1.5 tabular-nums">
											{#if typeof live.prices[item.symbol] === 'number'}
												<span class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" title="live"></span>
											{/if}
											<span>{fmtPrice(livePrice(item.symbol, q?.price))}</span>
										</div>
										<span
											class="text-xs font-medium {(q?.changePercent ?? 0) >= 0 ? 'text-chart-1' : 'text-chart-5'}"
										>
											{fmtPct(q?.changePercent)}
										</span>
									</div>
								</div>
								<div class="mt-2 flex items-center justify-between gap-2">
									<Sparkline values={spark} />
									<button
										type="button"
										class="text-muted-foreground hover:text-red-500"
										onclick={() => askRemove(item.symbol)}
										aria-label="Remove {item.symbol}"
									>
										<Trash2 class="h-4 w-4" />
									</button>
								</div>
								<Input
									type="text"
									class="mt-2 h-8 text-xs"
									placeholder="Add a note…"
									value={noteDrafts[item.symbol] ?? ''}
									oninput={(e) => (noteDrafts[item.symbol] = (e.target as HTMLInputElement).value)}
									onblur={() => saveNote(item.symbol)}
									onkeydown={(e) => {
										if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
									}}
								/>
							</div>
						{/each}
					</div>
				{/if}
			</CardContent>
		</Card>
	{/if}
</div>

<ConfirmDialog
	bind:open={removeOpen}
	title="Remove {removeTarget} from your watchlist?"
	description="You won't see its quotes or alerts here anymore. You can always add it back."
	confirmLabel="Remove"
	pending={removing}
	onconfirm={confirmRemove}
/>
