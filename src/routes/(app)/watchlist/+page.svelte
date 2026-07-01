<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useQuotes, type Quote } from '$lib/queries/portfolio.svelte';
	import { useWatchlist, useWatchlistMutations } from '$lib/queries/watchlist.svelte';
	import { sparklinesQueryOptions } from '$lib/queries/sparklines';
	import SymbolSearch from '$lib/components/SymbolSearch.svelte';
	import Sparkline from '$lib/components/Sparkline.svelte';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Trash2 from '@lucide/svelte/icons/trash-2';

	const auth = useAuth();
	const watchlist = useWatchlist();
	const mutations = useWatchlistMutations();

	const items = $derived(watchlist.data ?? []);
	const symbols = $derived(items.map((r) => r.symbol));

	// Live quotes (market-aware polling) + 24h sparklines.
	const quotes = useQuotes(() => symbols);
	const sparkQuery = createQuery(() => sparklinesQueryOptions(symbols));

	// Per-symbol note drafts so inline editing doesn't fight the live query.
	let noteDrafts = $state<Record<string, string>>({});
	$effect(() => {
		const next: Record<string, string> = {};
		for (const it of items) {
			next[it.symbol] = it.notes ?? '';
		}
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

	function move(index: number, dir: -1 | 1) {
		const target = index + dir;
		if (target < 0 || target >= items.length) return;
		const order = [...items];
		const [moved] = order.splice(index, 1);
		order.splice(target, 0, moved);
		mutations.reorder(order.map((r) => r.symbol));
	}

	function saveNote(symbol: string) {
		const draft = noteDrafts[symbol] ?? '';
		mutations.setNote(symbol, draft);
	}
</script>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-semibold">Watchlist</h1>
		<p class="text-sm text-muted-foreground">Track stocks you're watching — live prices, no position required.</p>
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
		<!-- Add stocks via search -->
		<Card>
			<CardHeader>
				<CardTitle>Add a stock</CardTitle>
				<CardDescription>Search a symbol to start tracking it.</CardDescription>
			</CardHeader>
			<CardContent>
				<div class="mx-auto max-w-md">
					<SymbolSearch
						onselect={(r) => mutations.add(r.symbol, r.name)}
						placeholder="Search symbol to track (e.g. AAPL, Tesla)…"
					/>
				</div>
			</CardContent>
		</Card>

		<Card>
			<CardHeader>
				<CardTitle>Tracked stocks</CardTitle>
				<CardDescription>
					{items.length} stock{items.length === 1 ? '' : 's'}
				</CardDescription>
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
					<div class="overflow-x-auto">
						<table class="w-full text-sm">
							<thead>
								<tr class="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
									<th class="w-10 px-2 py-2"></th>
									<th class="px-2 py-2">Symbol</th>
									<th class="px-2 py-2 text-right">Price</th>
									<th class="px-2 py-2 text-right">Chg %</th>
									<th class="px-2 py-2 text-center">24h</th>
									<th class="px-2 py-2">Notes</th>
									<th class="w-10 px-2 py-2"></th>
								</tr>
							</thead>
							<tbody>
								{#each items as item, i (item.symbol)}
									{@const q: Quote | undefined = quotes.data?.[item.symbol]}
									{@const spark = (sparkQuery.data?.[item.symbol] ?? []).map((p) => p.price)}
									<tr class="border-b last:border-0 hover:bg-accent/40">
										<td class="px-2 py-2 align-middle">
											<div class="flex flex-col">
												<button
													type="button"
													class="text-muted-foreground hover:text-foreground disabled:opacity-30"
													disabled={i === 0}
													onclick={() => move(i, -1)}
													aria-label="Move up"
												>
													<ChevronUp class="h-4 w-4" />
												</button>
												<button
													type="button"
													class="text-muted-foreground hover:text-foreground disabled:opacity-30"
													disabled={i === items.length - 1}
													onclick={() => move(i, 1)}
													aria-label="Move down"
												>
													<ChevronDown class="h-4 w-4" />
												</button>
											</div>
										</td>
										<td class="px-2 py-2 align-middle">
											<a href="/stock/{item.symbol}" class="block">
												<span class="font-semibold">{item.symbol}</span>
												<span class="block truncate text-xs text-muted-foreground">
													{item.name ?? item.symbol}
												</span>
											</a>
										</td>
										<td class="px-2 py-2 text-right align-middle tabular-nums">
											{fmtPrice(q?.price)}
										</td>
										<td
											class="px-2 py-2 text-right align-middle tabular-nums {(q?.changePercent ?? 0) >= 0
												? 'text-chart-1'
												: 'text-chart-5'}"
										>
											{fmtPct(q?.changePercent)}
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
												onkeydown={(e) => {
													if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
												}}
											/>
										</td>
										<td class="px-2 py-2 align-middle">
											<button
												type="button"
												class="text-muted-foreground hover:text-red-500"
												onclick={() => mutations.remove(item.symbol)}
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
				{/if}
			</CardContent>
		</Card>
	{/if}
</div>
