<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { flip } from 'svelte/animate';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useQuotes, type Quote } from '$lib/queries/portfolio.svelte';
	import { useWatchlist, useWatchlistMutations } from '$lib/queries/watchlist.svelte';
	import { sparklinesQueryOptions } from '$lib/queries/sparklines';
	import type { OHLCVCandle } from '$lib/queries/history';
	import SymbolSearch from '$lib/components/SymbolSearch.svelte';
	import Sparkline from '$lib/components/Sparkline.svelte';
	import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import BarChart from '$lib/components/BarChart.svelte';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import StockLogo from '$lib/components/StockLogo.svelte';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import Star from '@lucide/svelte/icons/star';
	import { lang, locale } from '$lib/i18n';

	const auth = useAuth();
	const watchlist = useWatchlist();
	const mutations = useWatchlistMutations();

	const items = $derived(watchlist.data ?? []);
	const symbols = $derived(items.map((r) => r.symbol));

	const quotes = useQuotes(() => symbols);
	const spark24h = createQuery(() => sparklinesQueryOptions(symbols, 24));

	type SortKey = 'manual' | 'symbol' | 'price' | 'changePercent';
	let sortKey = $state<SortKey>('manual');
	let sortDir = $state<'asc' | 'desc'>('asc');
	let selectedSymbol = $state<string | null>(null);
	let noteDrafts = $state<Record<string, string>>({});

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

	// 6-month daily history (Yahoo, edge-cached) for the watchlist charts.
	// Selected symbol + top gainer are single-symbol; the index batches all.
	const selSym = $derived(selectedSymbol ?? '');
	const sel6m = createQuery(() => ({
		queryKey: ['history', selSym, '6mo', '1d'] as const,
		queryFn: async (): Promise<OHLCVCandle[]> => {
			if (!selSym) return [];
			const res = await fetch(`/api/yf/history?symbol=${encodeURIComponent(selSym)}&range=6mo&interval=1d`);
			if (!res.ok) return [];
			const json: unknown = await res.json();
			return Array.isArray(json) ? (json as OHLCVCandle[]) : [];
		},
		enabled: !!selSym,
		staleTime: 5 * 60_000,
		retry: 1
	}));
	const gainer6m = createQuery(() => ({
		queryKey: ['history', topGainer ?? '', '6mo', '1d'] as const,
		queryFn: async (): Promise<OHLCVCandle[]> => {
			if (!topGainer) return [];
			const res = await fetch(`/api/yf/history?symbol=${encodeURIComponent(topGainer)}&range=6mo&interval=1d`);
			if (!res.ok) return [];
			const json: unknown = await res.json();
			return Array.isArray(json) ? (json as OHLCVCandle[]) : [];
		},
		enabled: !!topGainer,
		staleTime: 5 * 60_000,
		retry: 1
	}));
	// Batch: every watchlist symbol's 6mo history (N calls, cached 5 min) for the index.
	const index6m = createQuery(() => ({
		queryKey: ['history', '6mo-index', [...symbols].sort()] as const,
		queryFn: async (): Promise<Record<string, OHLCVCandle[]>> => {
			const entries = await Promise.all(
				symbols.map(async (s): Promise<[string, OHLCVCandle[]]> => {
					const res = await fetch(`/api/yf/history?symbol=${encodeURIComponent(s)}&range=6mo&interval=1d`);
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
	// Top-3 daily gainers' 6mo history — drives the multi-series 'leading' chart.
	const top3 = $derived(ranked.slice(0, 3).map((r) => r.it.symbol));
	const top3_6m = createQuery(() => ({
		queryKey: ['history', 'top3-6mo', [...top3].sort()] as const,
		queryFn: async (): Promise<Record<string, OHLCVCandle[]>> => {
			const entries = await Promise.all(
				top3.map(async (s): Promise<[string, OHLCVCandle[]]> => {
					const res = await fetch(`/api/yf/history?symbol=${encodeURIComponent(s)}&range=6mo&interval=1d`);
					if (!res.ok) return [s, []];
					const json: unknown = await res.json();
					return [s, Array.isArray(json) ? (json as OHLCVCandle[]) : []];
				})
			);
			return Object.fromEntries(entries);
		},
		enabled: top3.length > 0,
		staleTime: 5 * 60_000,
		retry: 1
	}));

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

	/** Collapse daily candles to one bar per UTC month (last close wins),
	 *  so the 6-month BarChart shows ~6 monthly bars. */
	function toMonthly(candles: OHLCVCandle[]): { date: string; value: number }[] {
		const byMonth = new Map<string, number>();
		for (const c of [...candles].sort((a, b) => a.date.localeCompare(b.date))) {
			byMonth.set(c.date.slice(0, 7), c.close); // YYYY-MM, last wins
		}
		return [...byMonth.entries()].map(([k, v]) => ({
			date: new Date(k + '-01T00:00:00Z').toLocaleDateString(locale($lang), {
				month: 'short',
				timeZone: 'UTC'
			}),
			value: v
		}));
	}

	/** Monthly average index: rebase each symbol to 100 at its first candle,
	 *  then average across symbols per month. */
	function buildMonthlyIndex(
		syms: string[],
		data: Record<string, OHLCVCandle[]> | undefined
	): { date: string; value: number }[] {
		if (!data) return [];
		const monthMap = new Map<string, number[]>();
		for (const s of syms) {
			const series = data[s];
			if (!series || series.length < 2) continue;
			const sorted = [...series].sort((a, b) => a.date.localeCompare(b.date));
			const first = sorted[0].close || 1;
			const perMonth = new Map<string, number>();
			for (const c of sorted) perMonth.set(c.date.slice(0, 7), (c.close / first) * 100);
			for (const [k, v] of perMonth) {
				const bucket = monthMap.get(k) ?? [];
				bucket.push(v);
				monthMap.set(k, bucket);
			}
		}
		return [...monthMap.entries()]
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([k, vals]) => ({
				date: new Date(k + '-01T00:00:00Z').toLocaleDateString(locale($lang), {
					month: 'short',
					timeZone: 'UTC'
				}),
				value: vals.reduce((a, b) => a + b, 0) / vals.length
			}));
	}

	const selectedMonthly = $derived(toMonthly(sel6m.data ?? []));
	const gainerMonthly = $derived(toMonthly(gainer6m.data ?? []));
	const indexMonthly = $derived(buildMonthlyIndex(symbols, index6m.data));
	const selectedMonthlyFlat = $derived(
		selectedMonthly.length >= 2 && selectedMonthly.every((p) => p.value === selectedMonthly[0].value)
	);
	const gainerMonthlyFlat = $derived(
		gainerMonthly.length >= 2 && gainerMonthly.every((p) => p.value === gainerMonthly[0].value)
	);
	const indexMonthlyFlat = $derived(
		indexMonthly.length >= 2 && indexMonthly.every((p) => p.value === indexMonthly[0].value)
	);
	// 6-month trend (first vs last monthly bar) for the card footers.
	function trend(rows: { value: number }[]): number | null {
		if (rows.length < 2 || !rows[0].value) return null;
		return (rows[rows.length - 1].value / rows[0].value - 1) * 100;
	}
	const selectedTrend = $derived(trend(selectedMonthly));
	const gainerTrend = $derived(trend(gainerMonthly));
	const indexTrend = $derived(trend(indexMonthly));
	function fmtTrend(n: number | null): string {
		return n === null ? '—' : `${n >= 0 ? '+' : ''}${n.toFixed(1)}% over 6 months`;
	}

	// Multi-series 'leading' chart: top-3 daily gainers, each rebased to 100 at
	// its first month so the three share one axis. Returns rows keyed by month
	// with one field per symbol, plus the category (= symbol) list.
	const gainerMulti = $derived.by<{ rows: Record<string, unknown>[]; categories: string[] }>(() => {
		const data = top3_6m.data;
		if (!data || top3.length === 0) return { rows: [], categories: [] };
		const perSym: Record<string, Map<string, number>> = {};
		for (const s of top3) {
			const candles = data[s];
			if (!candles || candles.length < 2) continue;
			const sorted = [...candles].sort((a, b) => a.date.localeCompare(b.date));
			const first = sorted[0].close || 1;
			const m = new Map<string, number>();
			for (const c of sorted) m.set(c.date.slice(0, 7), (c.close / first) * 100);
			perSym[s] = m;
		}
		const cats = top3.filter((s) => perSym[s]);
		const months = new Set<string>();
		for (const s of cats) for (const k of perSym[s].keys()) months.add(k);
		const rows = [...months].sort().map((k) => {
			const row: Record<string, unknown> = {
				date: new Date(k + '-01T00:00:00Z').toLocaleDateString(locale($lang), { month: 'short', timeZone: 'UTC' })
			};
			for (const s of cats) row[s] = perSym[s]?.get(k) ?? 0;
			return row;
		});
		return { rows, categories: cats };
	});

	$effect(() => {
		const next: Record<string, string> = {};
		for (const it of items) next[it.symbol] = it.notes ?? '';
		noteDrafts = next;
	});

	function fmtPrice(v?: number): string {
		return v == null
			? '—'
			: '$' + v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	}
	function fmtPct(v?: number): string {
		return v == null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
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
</script>

<div class="space-y-6">
	<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<div>
			<h1 class="text-2xl font-semibold">Watchlist</h1>
			<p class="text-sm text-muted-foreground">
				Track stocks you're watching — live prices, no position required.
			</p>
		</div>
		{#if auth.isSignedIn}
			<div class="w-full max-w-md">
				<SymbolSearch
					onselect={(r) => mutations.add(r.symbol, r.name)}
					placeholder="Search symbol to track (e.g. AAPL, Tesla)…"
				/>
			</div>
		{/if}
	</div>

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
						<span class="text-sm font-normal text-muted-foreground">6 months</span>
					</CardTitle>
					<CardDescription>Monthly close · click any row to feature it</CardDescription>
				</CardHeader>
				<CardContent>
				{#if selectedMonthly.length < 2 || selectedMonthlyFlat}
					<div class="flex h-[250px] items-center justify-center text-center text-sm text-muted-foreground">
						Not enough price history yet for {selectedSymbol ?? 'this symbol'}.
					</div>
				{:else}
					<BarChart
						data={selectedMonthly}
						index="date"
						categories={['value']}
						valueFormatter={(n) => fmtPrice(n)}
					/>
					{/if}
				</CardContent>
				<CardFooter>
					<div class="flex items-center gap-2 text-sm leading-none font-medium">
						{#if (selectedTrend ?? 0) >= 0}
							<TrendingUp class="size-4 text-chart-1" />
						{:else}
							<TrendingDown class="size-4 text-chart-5" />
						{/if}
						{fmtTrend(selectedTrend)}
					</div>
				</CardFooter>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>Watchlist Index</CardTitle>
					<CardDescription>Average performance (rebased to 100) · 6 months</CardDescription>
				</CardHeader>
				<CardContent>
				{#if indexMonthly.length < 2 || indexMonthlyFlat}
					<div class="flex h-[250px] items-center justify-center text-center text-sm text-muted-foreground">
						Not enough price history yet.
					</div>
				{:else}
					<BarChart
						data={indexMonthly}
						index="date"
						categories={['value']}
						colors={['var(--chart-2)']}
						valueFormatter={(n) => n.toFixed(2)}
					/>
					{/if}
				</CardContent>
				<CardFooter>
					<div class="flex items-center gap-2 text-sm leading-none font-medium">
						{#if (indexTrend ?? 0) >= 0}
							<TrendingUp class="size-4 text-chart-2" />
						{:else}
							<TrendingDown class="size-4 text-chart-5" />
						{/if}
						{fmtTrend(indexTrend)}
					</div>
				</CardFooter>
			</Card>
			</div>

	{#if topGainer}
		<Card>
			<CardHeader>
				<CardTitle class="flex items-center gap-2">
					<Star class="size-4" />
					Bar Chart - Multiple
					<span class="text-sm font-normal text-muted-foreground">leading the watchlist · 6 months</span>
				</CardTitle>
				<CardDescription>Top 3 daily gainers, rebased to 100 · 6 months</CardDescription>
			</CardHeader>
			<CardContent>
			{#if gainerMulti.rows.length < 2}
				<div class="flex h-[250px] items-center justify-center text-center text-sm text-muted-foreground">
					Not enough price history yet for the top gainers.
				</div>
			{:else}
				<BarChart
					data={gainerMulti.rows}
					index="date"
					categories={gainerMulti.categories}
					valueFormatter={(n) => n.toFixed(0)}
				/>
				{/if}
			</CardContent>
			<CardFooter>
				<div class="flex flex-wrap items-center gap-3 text-sm leading-none font-medium">
					<div class="flex items-center gap-2">
						{#if (gainerTrend ?? 0) >= 0}
							<TrendingUp class="size-4 text-chart-1" />
						{:else}
							<TrendingDown class="size-4 text-chart-5" />
						{/if}
						{topGainer} {fmtTrend(gainerTrend)}
					</div>
					{#each gainerMulti.categories as sym, i (sym)}
						<span class="flex items-center gap-1.5 text-muted-foreground">
							<span class="size-2 rounded-[2px]" style="background: var(--chart-{i + 1})"></span>
							{sym}
						</span>
					{/each}
				</div>
			</CardFooter>
		</Card>
	{/if}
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
						No tracked stocks yet — search above to add one.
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
											{fmtPrice(q?.price)}
											{#if q?._stale}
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
													mutations.remove(item.symbol);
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
										<div class="tabular-nums">{fmtPrice(q?.price)}</div>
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
										onclick={() => mutations.remove(item.symbol)}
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
