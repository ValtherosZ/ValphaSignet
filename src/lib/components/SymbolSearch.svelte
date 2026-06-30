<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import Search from '@lucide/svelte/icons/search';
	import { screenerSearchQueryOptions, type ScreenerResult } from '$lib/queries/screener';
	import { Input } from '$lib/components/ui/input';
	import { Skeleton } from '$lib/components/ui/skeleton';

	let {
		onselect,
		placeholder = 'Search symbol (e.g. AAPL, Apple)…',
		limit = 8
	}: {
		onselect: (result: ScreenerResult) => void;
		placeholder?: string;
		limit?: number;
	} = $props();

	let term = $state('');
	let debounced = $state('');
	let activeIndex = $state(0);

	// Debounce the input — only fire the query 250ms after typing settles.
	$effect(() => {
		const t = term;
		const handle = setTimeout(() => {
			debounced = t.trim();
			activeIndex = 0;
		}, 250);
		return () => clearTimeout(handle);
	});

	const query = createQuery(() => screenerSearchQueryOptions(debounced, limit));
	const results = $derived(query.data ?? []);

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

	function onKeydown(e: KeyboardEvent): void {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			if (results.length) activeIndex = (activeIndex + 1) % results.length;
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			if (results.length) activeIndex = (activeIndex - 1 + results.length) % results.length;
		} else if (e.key === 'Enter') {
			const r = results[activeIndex];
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
			class="pl-9"
			autocomplete="off"
		/>
	</div>

	<div class="min-h-[160px] flex-1 overflow-y-auto rounded-md border border-border/60">
		{#if debounced === ''}
			<div class="flex min-h-[160px] items-center justify-center p-4 text-center text-xs text-muted-foreground">
				Start typing to search US stocks.
			</div>
		{:else if query.isPending}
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
		{:else if results.length === 0}
			<div class="flex min-h-[160px] items-center justify-center p-4 text-center text-xs text-muted-foreground">
				No matches for &ldquo;{debounced}&rdquo;.
			</div>
		{:else}
			<ul class="m-0 list-none p-1">
				{#each results as r, i (r.symbol)}
					<li>
						<button
							type="button"
							onclick={() => choose(r)}
							onmouseenter={() => (activeIndex = i)}
							class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors {i ===
							activeIndex
								? 'bg-accent text-accent-foreground'
								: 'hover:bg-accent/60'}"
						>
							<span class="w-16 shrink-0 font-semibold">{r.symbol}</span>
							<span class="flex-1 truncate text-xs text-muted-foreground">{r.name}</span>
							<span class="shrink-0 text-xs tabular-nums">{fmtPrice(r.price)}</span>
							<span
								class="w-16 shrink-0 text-right text-xs font-medium tabular-nums {(r.changePercent ??
								0) >= 0
									? 'text-chart-1'
									: 'text-chart-5'}"
							>
								{fmtPct(r.changePercent)}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>
