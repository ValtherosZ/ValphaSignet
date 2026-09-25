<script lang="ts">
	/**
	 * Charts lab — TanStack Charts 0.14 evaluation route (trial, additive).
	 *
	 * Side-by-side: the trial TanStackCandlestick (SVG grammar) vs the
	 * production LightweightChart (canvas, lightweight-charts v5), fed by
	 * the exact same history query. The live section drains the WS trade
	 * candle at 4Hz into both charts so the streaming story can be compared
	 * (TanStack: keyed definition reconcile; LWC: rAF series.update()).
	 *
	 * Not linked in navigation — reached at /charts-lab. Rollback = delete.
	 */
	import { createQuery } from '@tanstack/svelte-query';
	import { page } from '$app/state';
	import { historyQueryOptions, candlesToCandles } from '$lib/queries/history';
	import { useLiveTrades, type LiveCandle } from '$lib/live/use-live-trades.svelte';
	import TanStackCandlestick, { type CandleRow } from '$lib/charts/TanStackCandlestick.svelte';
	import LightweightChart from '$lib/charts/LightweightChart.svelte';
	import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Skeleton } from '$lib/components/ui/skeleton';

	const RANGES = ['5d', '1mo', '3mo', '6mo', '1y', '5y'] as const;
	type Range = (typeof RANGES)[number];

	let symbolInput = $state(page.params.symbol ?? 'NVDA');
	let symbol = $state('NVDA');
	let range = $state<Range>('1y');

	function applySymbol() {
		const clean = symbolInput.trim().toUpperCase();
		if (clean) symbol = clean;
	}

	const live = useLiveTrades(() => symbol);

	const candleQuery = createQuery(() => ({ ...historyQueryOptions(symbol, range) }));
	const candleData = $derived(candleQuery.data ? candlesToCandles(candleQuery.data) : []);

	const historyRows = $derived<CandleRow[]>(
		candleData.map((c) => ({
			date: new Date(`${c.time}T00:00:00Z`),
			open: c.open,
			high: c.high,
			low: c.low,
			close: c.close
		}))
	);

	// --- Live WS candle: ONE drain point feeds BOTH charts ------------------
	// drainCandle() is dirty-flag gated, so only a single consumer may call
	// it — the 250ms interval below. TanStack gets the reactive `liveRow`;
	// the canvas chart reads the plain `latestCandle` via getBuffer (its
	// rAF loop re-serves the same bar until the next tick, which LWC treats
	// as an in-place update).
	let liveRow = $state<CandleRow | null>(null);
	let liveUpdates = $state(0);
	let latestCandle: LiveCandle | null = null;

	function sameUtcDay(a: Date, b: Date): boolean {
		return (
			a.getUTCFullYear() === b.getUTCFullYear() &&
			a.getUTCMonth() === b.getUTCMonth() &&
			a.getUTCDate() === b.getUTCDate()
		);
	}

	$effect(() => {
		void symbol; // reconnect per symbol; drop the stale live bar
		liveRow = null;
		latestCandle = null;
		const timer = setInterval(() => {
			const drained = live.drainCandle();
			if (drained.length > 0) {
				const c = drained[drained.length - 1];
				latestCandle = c;
				liveRow = {
					date: new Date(c.time * 1000),
					open: c.open,
					high: c.high,
					low: c.low,
					close: c.close
				};
				liveUpdates++;
			}
		}, 250);
		return () => clearInterval(timer);
	});

	/** History + the live partial bar (replaces today's history bar if present). */
	const rows = $derived.by<CandleRow[]>(() => {
		if (!liveRow) return historyRows;
		const last = historyRows[historyRows.length - 1];
		if (last && sameUtcDay(last.date, liveRow.date)) {
			return [...historyRows.slice(0, -1), liveRow];
		}
		return [...historyRows, liveRow];
	});
</script>

<svelte:head>
	<title>Charts Lab — ValphaSignet</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-semibold">Charts Lab</h1>
		<p class="text-sm text-muted-foreground">
			TanStack Charts 0.14 evaluation — same data, same live stream as production
		</p>
	</div>

	<Card>
		<CardContent class="flex flex-wrap items-end gap-3 pt-6">
			<form
				class="flex items-end gap-2"
				onsubmit={(e) => {
					e.preventDefault();
					applySymbol();
				}}
			>
				<div class="space-y-1">
					<label class="text-xs text-muted-foreground" for="symbol">Symbol</label>
					<Input id="symbol" bind:value={symbolInput} class="w-28 uppercase" placeholder="NVDA" />
				</div>
				<Button type="submit" size="sm">Load</Button>
			</form>
			<div class="flex flex-wrap gap-2">
				{#each RANGES as r}
					<Button variant={range === r ? 'default' : 'outline'} size="sm" onclick={() => (range = r)}>
						{r.toUpperCase()}
					</Button>
				{/each}
			</div>
			<div class="ms-auto flex items-center gap-2 text-xs text-muted-foreground">
				<span
					class="size-2 rounded-full {live.status === 'open'
						? 'bg-emerald-500'
						: live.status === 'connecting'
							? 'bg-amber-500'
							: 'bg-muted-foreground/40'}"
				></span>
				WS {live.status} · {liveUpdates} live updates
			</div>
		</CardContent>
	</Card>

	{#if candleQuery.isPending}
		<Skeleton class="h-[400px] w-full" />
	{:else if candleQuery.isError}
		<Card>
			<CardHeader>
				<CardTitle>History unavailable</CardTitle>
				<CardDescription>
					{candleQuery.error instanceof Error ? candleQuery.error.message : 'fetch failed'}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<Button variant="outline" size="sm" onclick={() => void candleQuery.refetch()}>Retry</Button>
			</CardContent>
		</Card>
	{:else}
		<Card>
			<CardHeader>
				<CardTitle>TanStack Charts (trial)</CardTitle>
				<CardDescription>SVG grammar — link wick + rect body, keyed reconcile on updates</CardDescription>
			</CardHeader>
			<CardContent>
				<TanStackCandlestick data={rows} height={400} />
			</CardContent>
		</Card>

		<Card>
			<CardHeader>
				<CardTitle>Lightweight Charts (production)</CardTitle>
				<CardDescription>Canvas — lightweight-charts v5, rAF series.update() streaming</CardDescription>
			</CardHeader>
			<CardContent>
				<LightweightChart
					type="candlestick"
					data={candleData}
					height={400}
					valuePrefix="$"
					getBuffer={() => (latestCandle ? [latestCandle] : [])}
				/>
			</CardContent>
		</Card>
	{/if}
</div>
