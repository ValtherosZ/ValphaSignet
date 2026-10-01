<script lang="ts">
	import { positions } from '$lib/data/portfolio';

	/** Demo watchlist extras beyond the held positions — same story set as
	 *  the WatchlistCard mock so the strip never contradicts the page. */
	const extras: Array<{ symbol: string; dayPct: number }> = [
		{ symbol: 'MSFT', dayPct: 0.8 },
		{ symbol: 'GOOGL', dayPct: -0.4 },
		{ symbol: 'SPY', dayPct: 0.3 },
		{ symbol: 'SOL-USD', dayPct: 2.1 }
	];

	const items = [
		...positions.map((p) => ({ symbol: p.symbol, dayPct: p.dayPct })),
		...extras
	];

	const fmt = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
</script>

<!-- Live-market feel: a marquee of the demo book. `.animate-ticker` lives in
     globals.css (translateX -50%); the list renders twice for a seamless
     loop, second copy hidden from a11y. Entirely CSS-driven, pauses under
     prefers-reduced-motion (guard in globals.css). -->
<div class="overflow-clip border-y border-hairline bg-[var(--ls-surface-card)] py-2.5" aria-hidden="true">
	<div class="animate-ticker flex w-max items-center gap-8 pr-8">
		{#each [0, 1] as copy (copy)}
			<div class="flex items-center gap-8" class:invisible={copy === 1}>
				{#each items as item (item.symbol)}
					<span class="num flex items-center gap-2 text-[0.75rem] whitespace-nowrap">
						<span class="text-ink-2">{item.symbol}</span>
						<span style={`color: var(${item.dayPct >= 0 ? '--ls-status-positive' : '--ls-status-negative'})`}>
							{fmt(item.dayPct)}
						</span>
					</span>
				{/each}
			</div>
		{/each}
	</div>
</div>
