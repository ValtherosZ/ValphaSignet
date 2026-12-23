<script lang="ts">
	import LightweightChart from '$lib/charts/LightweightChart.svelte';
	import type { ChartMarker } from '$lib/charts/markers-overlay';
	import { useLiveTrades, type LiveCandle } from '$lib/live/use-live-trades.svelte';
	import { mergeLiveCandle } from '$lib/charts/live-candle';
	import StockLogo from '$lib/components/StockLogo.svelte';
	import { useWatchlist } from '$lib/queries/watchlist.svelte';
	import { useWatchlistMutations } from '$lib/queries/watchlist.svelte';
	import { Card, CardContent, CardHeader } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { Tabs, TabsList, TabsTrigger } from '$lib/components/ui/tabs';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Star from '@lucide/svelte/icons/star';
	import { lang, locale } from '$lib/i18n';
	import { useFxRates, useDisplayCurrency, convertUsd } from '$lib/fx/fx.svelte';
	import type { ChartDataPoint } from '$lib/actions/chart';

	type ChartType = 'candlestick' | 'area' | 'line';

	let {
		symbol,
		candles,
		volumes = [],
		range = $bindable('1y'),
		ranges = ['5d', '1mo', '3mo', '6mo', '1y', '5y'],
		markers = [],
		loading = false,
		height = 460
	}: {
		symbol: string;
		/** OHLC candles for the selected range (the page owns the query). */
		candles: ChartDataPoint[];
	/** Volume bars, colored per-point up/down (e.g. `candlesToVolume`). */
	volumes?: ChartDataPoint[];
	range?: string;
	ranges?: readonly string[];
	markers?: ChartMarker[];
	loading?: boolean;
	height?: number;
} = $props();

	// Track toggle: add/remove this symbol from the user's watchlist. The
	// shared mutations surface success/limit/error toasts themselves.
	const watchlist = useWatchlist();
	const watchlistMutations = useWatchlistMutations();
	const tracked = $derived(
		(watchlist.data ?? []).some((r) => r.symbol.toUpperCase() === symbol.toUpperCase())
	);
	function toggleTrack(): void {
		if (tracked) watchlistMutations.remove(symbol);
		else watchlistMutations.add(symbol);
	}

	const live = useLiveTrades(() => symbol);

	// Today's bar of the loaded history. The live candle starts at the first
	// trade after the page loaded; folded into this bar it keeps the day's
	// real open and range instead of replacing them (see mergeLiveCandle).
	const historyLast = $derived(candles.length > 0 ? candles[candles.length - 1] : undefined);
	const drainLive = (): LiveCandle[] => live.drainCandle().map((c) => mergeLiveCandle(c, historyLast));

	let chartType = $state<ChartType>('candlestick');
	let showVolume = $state(true);
	let liveUpdates = $state(true);

	// Header numbers: live trade price wins; fall back to the last candle close.
	const lastClose = $derived(
		candles.length > 0 ? (candles[candles.length - 1].close as number) : null
	);
	const prevClose = $derived(
		candles.length > 1 ? (candles[candles.length - 2].close as number) : null
	);
	const price = $derived(live.lastPrice ?? lastClose);
	const changeAbs = $derived(price !== null && prevClose !== null ? price - prevClose : null);
	const changePct = $derived(changeAbs !== null && prevClose ? changeAbs / prevClose : null);

	// Display-currency conversion for the header numbers (identity when USD
	// or FX rates are unavailable). Chart axes/crosshair stay USD — converting
	// every live tick would need a rate lookup per frame.
	const fxQuery = useFxRates();
	const { currency: displayCurrency } = useDisplayCurrency();

	const currency = (n: number) =>
		convertUsd(n, displayCurrency, fxQuery.data).toLocaleString(locale($lang), {
			style: 'currency',
			currency: displayCurrency,
			maximumFractionDigits: 2
		});
	const signed = (n: number) => `${n >= 0 ? '+' : '-'}${currency(Math.abs(n))}`;
	const signedPct = (n: number) => `${n >= 0 ? '+' : '-'}${Math.abs(n * 100).toFixed(2)}%`;

	// Area/line modes plot the close series.
	const lineData = $derived(candles.map((c) => ({ time: c.time, value: c.close as number })));
</script>

<Card>
	<CardHeader class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<!-- ChartHeader: symbol / price / change -->
		<div class="flex items-center gap-3">
			<StockLogo {symbol} size="lg" />
			<div>
				<div class="flex items-baseline gap-2">
					<h2 class="text-2xl font-semibold">{symbol}</h2>
					<button
						type="button"
						onclick={toggleTrack}
						aria-pressed={tracked}
						title={tracked ? 'Remove from watchlist' : 'Track in watchlist'}
						class="rounded-md p-1 transition-colors hover:bg-accent"
					>
						<Star
							class="h-5 w-5 {tracked ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground'}"
						/>
					</button>
					{#if live.status === 'open'}
						<span
							class="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-500"
						>
							<span class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500"></span>
							Live
						</span>
					{/if}
				</div>
				<p class="text-sm text-muted-foreground">Price action &amp; volume</p>
			</div>
		</div>
		<div class="flex items-baseline gap-3 tabular-nums">
			<span class="text-2xl font-semibold">{price !== null ? currency(price) : '—'}</span>
			{#if changeAbs !== null && changePct !== null}
				<span class="text-sm font-medium {changeAbs >= 0 ? 'text-emerald-500' : 'text-red-500'}">
					{signed(changeAbs)} ({signedPct(changePct)})
				</span>
			{/if}
		</div>
	</CardHeader>

	<CardContent class="flex flex-col gap-3">
		<!-- ChartToolbar: type tabs / range buttons / options -->
		<div class="flex flex-wrap items-center justify-between gap-2">
			<Tabs bind:value={chartType}>
				<TabsList>
					<TabsTrigger value="candlestick">Candles</TabsTrigger>
					<TabsTrigger value="area">Area</TabsTrigger>
					<TabsTrigger value="line">Line</TabsTrigger>
				</TabsList>
			</Tabs>
			<div class="flex flex-wrap items-center gap-2">
				{#each ranges as r (r)}
					<Button
						variant={range === r ? 'default' : 'outline'}
						size="sm"
						onclick={() => (range = r)}
					>
						{r.toUpperCase()}
					</Button>
				{/each}
				<DropdownMenu.Root>
					<DropdownMenu.Trigger>
						<Button variant="outline" size="sm">
							Options
							<ChevronDown class="size-4" />
						</Button>
					</DropdownMenu.Trigger>
					<DropdownMenu.Content align="end">
						<DropdownMenu.CheckboxItem
							checked={showVolume}
							onCheckedChange={(c) => (showVolume = c)}
						>
							Volume pane
						</DropdownMenu.CheckboxItem>
						<DropdownMenu.CheckboxItem
							checked={liveUpdates}
							onCheckedChange={(c) => (liveUpdates = c)}
						>
							Live updates
						</DropdownMenu.CheckboxItem>
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			</div>
		</div>

		{#if loading}
			<div style="height: {height}px">
				<Skeleton class="h-full w-full" />
			</div>
		{:else if candles.length === 0}
			<div
				class="flex items-center justify-center text-sm text-muted-foreground"
				style="height: {height}px"
			>
				No data available
			</div>
		{:else}
			<LightweightChart
				type={chartType}
				data={chartType === 'candlestick' ? candles : lineData}
				volume={showVolume && volumes.length > 0 ? volumes : undefined}
				{markers}
				{height}
				valuePrefix="$"
				getBuffer={liveUpdates ? drainLive : undefined}
			/>
		{/if}
	</CardContent>
</Card>
