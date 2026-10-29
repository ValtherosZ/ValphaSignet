<script lang="ts">
	/**
	 * Watchlist mock — symbols watched but NOT held (no position rows), the
	 * app's signature surface alongside positions. Same illustrative rules
	 * as the rest of data/portfolio.ts.
	 */
	import Sparkline from './Sparkline.svelte';
	import Bell from '@lucide/svelte/icons/bell';
	import DemoLogo from './DemoLogo.svelte';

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
			last: 488.14,
			dayPct: 1.01,
			alert: '≥ 490',
			spark: [478.2, 480.8, 479.9, 482.1, 483.6, 482.9, 484.3, 485.1, 484.8, 486.4, 487.3, 488.14]
		},
		{
			symbol: 'GOOGL',
			name: 'Alphabet',
			last: 349.54,
			dayPct: -0.7,
			alert: '≤ 345',
			spark: [354.8, 354.2, 354.9, 352.8, 351.5, 352.1, 351.6, 350.1, 350.4, 349.9, 349.7, 349.54]
		},
		{
			symbol: 'SPY',
			name: 'S&P 500 ETF',
			last: 566.7,
			dayPct: 0.29,
			spark: [563.4, 564.1, 563.7, 565.0, 565.8, 565.3, 565.9, 566.1, 565.7, 566.2, 566.4, 566.7]
		},
		{
			symbol: 'SOL-USD',
			name: 'Solana',
			last: 98.62,
			dayPct: -0.02,
			alert: '±5% / 60m',
			spark: [97.1, 98.4, 97.2, 99.8, 99.3, 98.1, 100.6, 99.9, 98.8, 99.7, 98.8, 98.62]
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
			<li class="flex items-center gap-2.5 border-b border-hairline px-3 py-2.5 last:border-0 sm:gap-3">
				<DemoLogo symbol={r.symbol} size="xs" />
				<div class="min-w-0 flex-1">
					<p class="num text-[0.8125rem] font-medium text-ink">{r.symbol}</p>
					<p class="truncate text-[0.6875rem] text-ink-3">{r.name}</p>
					<!-- Phones: the alert chip sits under the name so the row never overflows. -->
					{#if r.alert}
						<span
							class="num mt-1 inline-flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-[0.625rem] text-ink-3 sm:hidden"
							style="background: var(--ls-surface-hover)"
							title="Alert armed"
						>
							<Bell size={10} />
							{r.alert}
						</span>
					{/if}
				</div>
				<!-- Fixed-size box: the line scales inside it (viewBox) instead of being squeezed by flex.
				     Hidden below 360px (same idea as PositionsTable): there is no room for it there. -->
				<Sparkline
					values={r.spark}
					tone={r.dayPct >= 0 ? 'positive' : 'negative'}
					class="hidden h-[22px] w-14 shrink-0 min-[360px]:block sm:w-[72px]"
				/>
				<div class="w-[4.75rem] shrink-0 text-right">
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
						class="num hidden shrink-0 items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-[0.625rem] text-ink-3 sm:flex"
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
		In the app these quotes are live — watch any symbol without opening a position; alerts work the same.
	</p>
</div>
