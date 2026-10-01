<script lang="ts">
	import { totals } from '$lib/data/portfolio';
	import PositionsTable from '../mock/PositionsTable.svelte';
	import WatchlistCard from '../mock/WatchlistCard.svelte';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import { groupDraw } from '$lib/actions/draw-in';
	import { countUp } from '$lib/actions/count-up';

	const allocation = [
		{ label: 'Stocks', weight: 46.8, color: 'var(--ls-content-primary)' },
		{ label: 'ETFs', weight: 16.4, color: 'var(--ls-content-muted)' },
		{ label: 'Crypto', weight: 36.8, color: 'var(--ls-brand-primary)' }
	];

	const money = (n: number, digits = 0) =>
		n.toLocaleString('en-US', {
			minimumFractionDigits: digits,
			maximumFractionDigits: digits
		});
</script>

<!-- Row 1 — chapter opening, 2 + 1 -->
<div id="watch" class="scroll-mt-20 p-5 sm:p-7 lg:col-span-2 lg:p-9" use:motionReveal>
	<p class="label"><span class="text-ink-3">01</span> — Watch</p>
	<h3 class="mt-3 text-[1.5rem] font-semibold leading-tight text-ink">
		Everything you hold, in one reading.
	</h3>
	<p class="mt-3.5 max-w-[38rem] text-[0.9375rem] leading-relaxed text-ink-2">
		Enter your positions once. ValphaSignet keeps value, allocation, cost basis and open P&L current
		against quotes that refresh in seconds, and it treats a stock, an ETF and a coin as the same kind
		of row. Nothing is connected to a broker — you decide what is tracked.
	</p>
</div>

<div class="p-5 sm:p-7 lg:p-9" use:motionReveal={{ delay: 120 }}>
	<p class="label">Net worth</p>
	<!-- Count-ups run post-hydration (action), so SSR renders the final
	     value — no flash, no mismatch, reduced-motion renders instantly. -->
	<p class="figure mt-3 text-[1.75rem] leading-none text-ink">$<span
			use:countUp={{ value: totals.value, duration: 1.4, format: (v) => money(Math.round(v)) }}>{money(totals.value)}</span
		></p>
	<dl class="mt-4 space-y-1.5 text-[0.8125rem]">
		<div class="flex items-baseline justify-between gap-3">
			<dt class="text-ink-3">Today</dt>
			<dd class="num" style="color: var(--ls-status-positive)">
				+<span
					use:countUp={{ value: totals.dayChange, duration: 1.4, format: (v) => money(v, 2) }}>{money(totals.dayChange, 2)}</span
				> (+{totals.dayPct.toFixed(2)}%)
			</dd>
		</div>
		<div class="flex items-baseline justify-between gap-3">
			<dt class="text-ink-3">Open P&L</dt>
			<dd class="num" style="color: var(--ls-status-positive)">
				+<span
					use:countUp={{ value: totals.openPnl, duration: 1.4, format: (v) => money(Math.round(v)) }}>{money(totals.openPnl)}</span
				> (+{totals.openPnlPct.toFixed(1)}%)
			</dd>
		</div>
		<div class="flex items-baseline justify-between gap-3">
			<dt class="text-ink-3">Cost basis</dt>
			<dd class="num text-ink-2">$<span
					use:countUp={{ value: totals.costBasis, duration: 1.4, format: (v) => money(Math.round(v)) }}>{money(totals.costBasis)}</span
				></dd>
		</div>
	</dl>

	<p class="label mt-6">Allocation</p>
	<div class="alloc mt-2.5 flex h-2 w-full overflow-hidden rounded-[2px]" use:groupDraw>
		{#each allocation as slice, i (slice.label)}
			<span
				class="drawn-slice"
				style={`--w:${slice.weight}%; background:${slice.color}; transition-delay:${i * 140}ms`}
			></span>
		{/each}
	</div>
	<ul class="mt-3 space-y-1">
		{#each allocation as slice (slice.label)}
			<li class="flex items-center gap-2 text-[0.75rem]">
				<span class="h-2 w-2 shrink-0 rounded-[1px]" style={`background:${slice.color}`}></span>
				<span class="text-ink-2">{slice.label}</span>
				<span class="num ml-auto text-ink-3">{slice.weight}%</span>
			</li>
		{/each}
	</ul>
</div>

<!-- Row 2 — the portfolio + watchlist, full span -->
<div class="p-5 sm:p-7 lg:col-span-3 lg:p-9" use:motionReveal>
	<div class="grid gap-6 lg:grid-cols-[2fr_1fr]">
		<PositionsTable />
		<WatchlistCard />
	</div>
</div>

<style>
	/* Allocation grows into place when the group enters the viewport
	   (groupDraw adds .drawn); per-slice stagger via inline delay. */
	.drawn-slice {
		display: block;
		width: 0;
		transition: width 750ms cubic-bezier(0.22, 1, 0.36, 1);
	}
	:global(.drawn) .drawn-slice {
		width: var(--w);
	}
	@media (prefers-reduced-motion: reduce) {
		.drawn-slice {
			width: var(--w);
			transition: none;
		}
	}
</style>
