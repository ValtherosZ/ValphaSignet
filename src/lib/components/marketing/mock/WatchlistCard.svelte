<script lang="ts">
	/**
	 * Watchlist mock — symbols watched but NOT held (no position rows), the
	 * app's signature surface alongside positions. Same illustrative rules
	 * as the rest of data/portfolio.ts.
	 */
	import Sparkline from './Sparkline.svelte';
	import Bell from '@lucide/svelte/icons/bell';

	interface WatchRow {
		symbol: string;
		name: string;
		last: number;
		dayPct: number;
		alert?: string;
		spark: number[];
	}

	const rows: WatchRow[] = [
		{
			symbol: 'MSFT',
			name: 'Microsoft',
			last: 428.9,
			dayPct: 0.84,
			alert: '≥ 430',
			spark: [421.2, 422.8, 421.9, 424.1, 425.6, 424.9, 426.3, 427.1, 426.8, 427.9, 428.3, 428.9]
		},
		{
			symbol: 'GOOGL',
			name: 'Alphabet',
			last: 192.4,
			dayPct: -0.42,
			alert: '≤ 190',
			spark: [194.8, 194.2, 194.9, 193.8, 193.5, 194.1, 193.6, 193.1, 193.4, 192.9, 192.7, 192.4]
		},
		{
			symbol: 'SPY',
			name: 'S&P 500 ETF',
			last: 566.7,
			dayPct: 0.29,
			spark: [563.4, 564.1, 563.7, 565.0, 565.8, 565.3, 565.9, 566.1, 565.7, 566.2, 566.4, 566.7]
		},
		{
			symbol: 'SOL',
			name: 'Solana',
			last: 214.6,
			dayPct: 3.12,
			alert: '±5% / 60m',
			spark: [203.1, 205.4, 204.2, 207.8, 209.3, 208.1, 210.6, 211.9, 210.8, 212.7, 213.8, 214.6]
		}
	];

	const money = (n: number) =>
		n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
</script>

<div class="mock overflow-hidden">
	<div class="mock-head">
		<div class="flex items-center gap-2">
			<span class="label text-ink-2">Watchlist</span>
			<span class="num text-[0.6875rem] text-ink-3">{rows.length} tracked · no position</span>
		</div>
		<span class="label">Illustrative</span>
	</div>

	<ul>
		{#each rows as r (r.symbol)}
			<li class="flex items-center gap-3 border-b border-hairline px-3 py-2.5 last:border-0">
				<div class="min-w-0 flex-1">
					<p class="num text-[0.8125rem] font-medium text-ink">{r.symbol}</p>
					<p class="truncate text-[0.6875rem] text-ink-3">{r.name}</p>
				</div>
				<Sparkline values={r.spark} tone={r.dayPct >= 0 ? 'positive' : 'negative'} />
				<div class="w-[4.75rem] text-right">
					<p class="num text-[0.8125rem] text-ink-2">{money(r.last)}</p>
					<p
						class="num text-[0.6875rem]"
						style={r.dayPct >= 0 ? 'color: var(--ls-status-positive)' : 'color: var(--ls-status-negative)'}
					>
						{r.dayPct >= 0 ? '+' : ''}{r.dayPct.toFixed(2)}%
					</p>
				</div>
				{#if r.alert}
					<span
						class="num flex shrink-0 items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-[0.625rem] text-ink-3"
						style="background: var(--ls-surface-hover)"
						title="Alert armed"
					>
						<Bell size={10} />
						{r.alert}
					</span>
				{/if}
			</li>
		{/each}
	</ul>

	<p class="border-t border-hairline px-3 py-2 text-[0.75rem] text-ink-3">
		Quotes refresh in seconds. Watch any symbol without opening a position — alerts work the same.
	</p>
</div>
