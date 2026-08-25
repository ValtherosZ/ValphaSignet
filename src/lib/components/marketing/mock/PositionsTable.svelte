<script lang="ts">
	import { positions, totals } from '$lib/data/portfolio';
	import Sparkline from './Sparkline.svelte';
	import StockLogo from '$lib/components/StockLogo.svelte';

	let {
		limit = positions.length,
		showTotals = true,
		/** `dense` drops the secondary columns for narrow containers. */
		columns = 'full',
		class: className = ''
	}: {
		limit?: number;
		showTotals?: boolean;
		columns?: 'full' | 'dense';
		class?: string;
	} = $props();

	const rows = $derived(positions.slice(0, limit));
	const full = $derived(columns === 'full');

	const money = (n: number, digits = 2) =>
		n.toLocaleString('en-US', {
			minimumFractionDigits: digits,
			maximumFractionDigits: digits
		});
</script>

<div class="mock overflow-hidden {className}">
	<div class="mock-head">
		<div class="flex items-center gap-2">
			<span class="label text-ink-2">Positions</span>
			<span class="num text-[0.6875rem] text-ink-3">{positions.length} held</span>
		</div>
		<span class="label">Illustrative</span>
	</div>

	<table class="w-full border-collapse text-left">
		<thead>
			<tr class="border-b border-hairline">
				<th scope="col" class="label px-2 py-2 font-normal sm:px-3">Symbol</th>
				{#if full}
					<th scope="col" class="label hidden px-2 py-2 text-right font-normal sm:table-cell sm:px-3">
						Qty
					</th>
				{/if}
				{#if full}
					<th scope="col" class="label hidden px-2 py-2 text-right font-normal sm:px-3 lg:table-cell">
						Cost
					</th>
				{/if}
				<th scope="col" class="label px-2 py-2 text-right font-normal sm:px-3">Last</th>
				<th scope="col" class="label px-2 py-2 text-right font-normal sm:px-3">Day</th>
				{#if full}
					<th scope="col" class="label hidden px-2 py-2 text-right font-normal sm:px-3 md:table-cell">
						7d
					</th>
				{/if}
				<th scope="col" class="label px-2 py-2 text-right font-normal sm:px-3">Open P&L</th>
			</tr>
		</thead>
		<tbody>
			{#each rows as p (p.symbol)}
				<tr class="border-b border-hairline last:border-0">
				<td class="px-2 py-2.5 sm:px-3">
					<span class="flex items-center gap-1.5">
						<StockLogo symbol={p.symbol} size="xs" />
						<span class="num text-[0.8125rem] font-medium text-ink">{p.symbol}</span>
					</span>
					<span
						class="block max-w-[7.5rem] truncate text-[0.6875rem] text-ink-3 sm:max-w-[11rem]"
					>
						{p.name}
					</span>
				</td>
					{#if full}
						<td class="num hidden px-2 py-2.5 text-right text-[0.8125rem] text-ink-2 sm:table-cell sm:px-3">
							{p.qty}
						</td>
					{/if}
					{#if full}
						<td class="num hidden px-2 py-2.5 text-right text-[0.8125rem] text-ink-2 sm:px-3 lg:table-cell">
							{money(p.costBasis, p.costBasis > 1000 ? 0 : 2)}
						</td>
					{/if}
					<td class="num px-2 py-2.5 text-right text-[0.8125rem] text-ink sm:px-3">
						{money(p.last, p.last > 1000 ? 0 : 2)}
					</td>
					<td
						class="num px-2 py-2.5 text-right text-[0.8125rem] sm:px-3"
						style={`color: var(${p.dayPct >= 0 ? '--ls-status-positive' : '--ls-status-negative'})`}
					>
						{p.dayPct >= 0 ? '+' : '−'}{Math.abs(p.dayPct).toFixed(2)}%
					</td>
					{#if full}
						<td class="hidden px-2 py-2.5 sm:px-3 md:table-cell">
							<Sparkline
								values={p.spark}
								tone={p.dayPct >= 0 ? 'positive' : 'negative'}
								width={64}
								height={18}
								class="ml-auto block"
							/>
						</td>
					{/if}
					<td
						class="num px-2 py-2.5 text-right text-[0.8125rem] sm:px-3"
						style={`color: var(${p.openPnl >= 0 ? '--ls-status-positive' : '--ls-status-negative'})`}
					>
						{p.openPnl >= 0 ? '+' : '−'}{money(Math.abs(p.openPnl), 0)}
					</td>
				</tr>
			{/each}
		</tbody>
		{#if showTotals}
			<tfoot>
				<tr class="border-t border-line bg-surface-2/50">
					<td class="label px-2 py-2.5 text-ink-2 sm:px-3">Total</td>
					{#if full}<td class="hidden sm:table-cell"></td>{/if}
					{#if full}<td class="hidden lg:table-cell"></td>{/if}
					<td class="num px-2 py-2.5 text-right text-[0.8125rem] font-medium text-ink sm:px-3">
						{money(totals.value, 0)}
					</td>
					<td
						class="num px-2 py-2.5 text-right text-[0.8125rem] sm:px-3"
						style="color: var(--ls-status-positive)"
					>
						+{totals.dayPct.toFixed(2)}%
					</td>
					{#if full}<td class="hidden md:table-cell"></td>{/if}
					<td
						class="num px-2 py-2.5 text-right text-[0.8125rem] font-medium sm:px-3"
						style="color: var(--ls-status-positive)"
					>
						+{money(totals.openPnl, 0)}
					</td>
				</tr>
			</tfoot>
		{/if}
	</table>
</div>
