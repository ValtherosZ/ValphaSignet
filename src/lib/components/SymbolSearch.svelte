<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import Search from '@lucide/svelte/icons/search';
	import Star from '@lucide/svelte/icons/star';
	import { screenerSearchQueryOptions, type ScreenerResult } from '$lib/queries/screener';
	import { CRYPTO_CATALOG, cryptoToScreenerResult, isLikelyStockBase } from '$lib/config/crypto';
	import { Input } from '$lib/components/ui/input';
	import StockLogo from './StockLogo.svelte';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { useWatchlist, useWatchlistMutations } from '$lib/queries/watchlist.svelte';

	let {
		onselect,
		placeholder = 'Search US stocks & crypto…',
		limit = 20,
		trackable = false
	}: {
		onselect: (result: ScreenerResult) => void;
		placeholder?: string;
		limit?: number;
		/** Render a per-row star that adds/removes the symbol on the watchlist. */
		trackable?: boolean;
	} = $props();

	let term = $state('');
	let debounced = $state('');
	let activeIndex = $state(0);

	// Debounce the input — only fire the query 400ms after typing settles.
	$effect(() => {
		const t = term;
		const handle = setTimeout(() => {
			debounced = t.trim();
			activeIndex = 0;
		}, 400);
		return () => clearTimeout(handle);
	});

	const query = createQuery(() => screenerSearchQueryOptions(debounced, limit));
	const results = $derived(query.data ?? []);

	// Crypto typeahead: catalog matches for the term + a free-text fallback that
	// accepts ANY *-USD Yahoo symbol. Merged below the stock screener results so
	// users discover crypto alongside stocks and can add any Yahoo coin.
	const cryptoRows = $derived.by<ScreenerResult[]>(() => {
		const q = debounced.trim().toUpperCase();
		if (q.length < 2) return [];
		const base = q.replace(/-USD$/, '');
		const matches = CRYPTO_CATALOG.filter(
			(c) => c.symbol.replace('-USD', '').includes(base) || c.name.toUpperCase().includes(q)
		).map((c) => cryptoToScreenerResult(c.symbol, c.name));

		// Free-text: offer <BASE>-USD only when no stock matched the term —
		// otherwise typing a stock like "NVDA" would offer a bogus NVDA-USD.
		// Likely-stock bases (AAPL, …) never get the offer even on screener
		// misses — that's how AAPL-USD (a $0.18 token) ended up as "Apple".
		const existing = new Set([...results.map((r) => r.symbol), ...matches.map((m) => m.symbol)]);
		const freeText: ScreenerResult[] = [];
		if (
			/^[A-Z0-9]{2,10}$/.test(base) &&
			!isLikelyStockBase(base) &&
			results.length === 0 &&
			!existing.has(`${base}-USD`)
		) {
			freeText.push(cryptoToScreenerResult(`${base}-USD`, base));
		}
		return [...matches, ...freeText];
	});

	// Display list = stock screener results + crypto rows.
	const merged = $derived([...results, ...cryptoRows]);

	function fmtPrice(v?: number): string {
		return v == null
			? '\u2014'
			: '$' + v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	}

	function fmtPct(v?: number): string {
		return v == null ? '' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
	}

	function choose(r: ScreenerResult): void {
		onselect(r);
		term = '';
		debounced = '';
		activeIndex = 0;
	}

	// --- Track (watchlist) toggle on result rows ------------------------------
	const watchlistQuery = useWatchlist();
	const watchlistMutations = useWatchlistMutations();
	const trackedSymbols = $derived(
		new Set((watchlistQuery.data ?? []).map((w) => w.symbol.toUpperCase()))
	);

	function toggleTrack(r: ScreenerResult): void {
		const sym = r.symbol.toUpperCase();
		if (trackedSymbols.has(sym)) void watchlistMutations.remove(sym);
		else void watchlistMutations.add(sym, r.name);
	}

	function onKeydown(e: KeyboardEvent): void {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			if (merged.length) activeIndex = (activeIndex + 1) % merged.length;
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			if (merged.length) activeIndex = (activeIndex - 1 + merged.length) % merged.length;
		} else if (e.key === 'Enter') {
			const r = merged[activeIndex];
			if (r) {
				e.preventDefault();
				choose(r);
			}
		} else if (e.key === 'Escape') {
			term = '';
			debounced = '';
		}
	}
</script>

<div class="flex flex-col gap-2">
	<div class="relative">
		<Search class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
		<Input
			type="search"
			bind:value={term}
			{placeholder}
			onkeydown={onKeydown}
			class="pl-9 pr-9 bg-background text-center"
			autocomplete="off"
		/>
	</div>

	{#if debounced !== ''}
	<div class="min-h-[120px] max-h-[200px] flex-1 overflow-y-auto rounded-md border border-border">
		{#if query.isPending}
			<div class="flex flex-col gap-2 p-2">
				{#each Array(5) as _, i (i)}
					<Skeleton class="h-9 w-full" />
				{/each}
			</div>
		{:else if query.isError}
			<div class="flex min-h-[160px] items-center justify-center gap-1 p-4 text-center text-xs text-muted-foreground">
				Search failed.
				<button type="button" class="underline" onclick={() => query.refetch()}>Retry</button>
			</div>
		{:else if merged.length === 0}
			<div class="flex min-h-[160px] items-center justify-center p-4 text-center text-xs text-muted-foreground">
				No matches for &ldquo;{debounced}&rdquo;.
			</div>
		{:else}
			<ul class="m-0 list-none p-1">
				{#each merged as r, i (r.symbol)}
					<li class="flex items-center gap-1">
						<button
							type="button"
							onclick={() => choose(r)}
							onmouseenter={() => (activeIndex = i)}
							class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-left text-sm transition-colors {i ===
							activeIndex
								? 'bg-accent text-accent-foreground ring-1 ring-ring/30'
								: 'hover:bg-accent'}"
						>
							<StockLogo symbol={r.symbol} size="sm" />
							<span class="shrink-0 font-semibold">{r.symbol}</span>
							<span class="flex-1 truncate text-sm text-foreground/80">{r.name}</span>
							{#if r.__crypto}
								<span class="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600">crypto</span>
							{:else if !r.price}
								<!-- Yahoo-merged intl row — no price payload; badge the exchange. -->
								<span class="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">{r.exchange || 'INTL'}</span>
							{:else}
								<span class="shrink-0 text-sm tabular-nums text-foreground">{fmtPrice(r.price)}</span>
								<span
									class="w-16 shrink-0 text-right text-sm font-medium tabular-nums {(r.changePercent ??
									0) >= 0
										? 'text-chart-1'
										: 'text-chart-5'}"
								>
									{fmtPct(r.changePercent)}
								</span>
							{/if}
						</button>
						{#if trackable}
							<button
								type="button"
								onclick={(e) => {
									e.stopPropagation();
									toggleTrack(r);
								}}
								onmouseenter={() => (activeIndex = i)}
								title={trackedSymbols.has(r.symbol.toUpperCase())
									? 'Remove from watchlist'
									: 'Add to watchlist'}
								aria-label={trackedSymbols.has(r.symbol.toUpperCase())
									? `Remove ${r.symbol} from watchlist`
									: `Add ${r.symbol} to watchlist`}
								class="shrink-0 cursor-pointer rounded-md p-2 transition-colors hover:bg-accent {trackedSymbols.has(
									r.symbol.toUpperCase()
								)
									? 'text-amber-400'
									: 'text-muted-foreground'}"
							>
								<Star class="h-4 w-4 {trackedSymbols.has(r.symbol.toUpperCase()) ? 'fill-amber-400' : ''}" />
							</button>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>
	{/if}
</div>
