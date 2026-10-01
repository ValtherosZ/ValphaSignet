<script lang="ts">
	import { benchmarkCurve, curveMonths, equityCurve, performance, trades } from '$lib/data/portfolio';
	import { linePath, xAt } from '$lib/chart';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import { drawIn, groupDraw } from '$lib/actions/draw-in';

	const W = 800;
	const H = 240;
	const domain: [number, number] = [92.7, 128.9];
	const opts = { pad: 1, domain };

	const gridlines = [
		{ value: 120, top: 24.6 },
		{ value: 110, top: 52.2 },
		{ value: 100, top: 79.8 }
	];

	/* The drawdown window is highlighted rather than described: it is the part of
	   the curve a reviewer actually goes looking for. */
	const drawdownFrom = xAt(4, equityCurve.length, W);
	const drawdownTo = xAt(7.4, equityCurve.length, W);
</script>

<!-- Row 8 — 1 + 2 -->
<div id="review" class="scroll-mt-20 p-5 sm:p-7 lg:p-9" use:motionReveal>
	<p class="label"><span class="text-ink-3">05</span> — Review</p>
	<h3 class="mt-3 flex flex-wrap items-center gap-2.5 text-[1.5rem] font-semibold leading-tight text-ink">
		A record you can learn something from.
		<span
			class="num rounded-[2px] px-1.5 py-0.5 text-[0.625rem] font-medium uppercase tracking-wider"
			style="background: color-mix(in srgb, var(--ls-action-primary) 14%, transparent); color: var(--ls-action-primary)"
		>
			Investor plan
		</span>
	</h3>
	<p class="mt-3.5 text-[0.9375rem] leading-relaxed text-ink-2">
		Every fill is timestamped and filterable, with running P&L beside it. The performance measures sit
		on the same screen as the trades that produced them, including the drawdown you would rather not
		look at. <span class="text-ink-3">Advanced analytics is an Investor-tier feature.</span>
	</p>
</div>

<div class="p-5 sm:p-7 lg:col-span-2 lg:p-9" use:motionReveal>
	<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
		<p class="label">Growth of 100 · 2 Jan — 14 Aug 2026</p>
		<div class="flex items-center gap-5">
			<span class="flex items-center gap-2 text-[0.75rem] text-ink-2">
				<span class="h-[2px] w-4 rounded-full" style="background: var(--ls-status-positive)"></span>
				Portfolio <span class="num text-ink">+28.9%</span>
			</span>
			<span class="flex items-center gap-2 text-[0.75rem] text-ink-2">
				<span class="h-[2px] w-4 rounded-full" style="background: var(--ls-content-muted)"></span>
				S&P 500 <span class="num text-ink">+19.5%</span>
			</span>
		</div>
	</div>

	<div class="relative mt-5 h-[240px] w-full">
		{#each gridlines as line (line.value)}
			<div class="absolute inset-x-0 flex items-center" style={`top:${line.top}%`}>
				<span class="num w-8 shrink-0 text-[0.625rem] text-ink-3">{line.value}</span>
				<span class="h-px flex-1 bg-hairline"></span>
			</div>
		{/each}

	<div class="absolute inset-y-0 right-0 w-[calc(100%-2rem)]" use:groupDraw>
		<svg
			class="h-full w-full"
			viewBox={`0 0 ${W} ${H}`}
			preserveAspectRatio="none"
			fill="none"
			role="img"
			aria-label="Illustrative growth of 100 invested on 2 January 2026: the portfolio ends at 128.9 and the S&P 500 benchmark at 119.5, with a drawdown between mid-March and late April."
		>
			<rect
				class="dd-rect"
				x={drawdownFrom}
				y="0"
				width={drawdownTo - drawdownFrom}
				height={H}
				fill="var(--ls-emphasis)"
				fill-opacity="0.08"
			></rect>
			<path
				d={linePath(benchmarkCurve, W, H, opts)}
				stroke="var(--ls-content-muted)"
				stroke-width="1.25"
				stroke-dasharray="4 3"
				vector-effect="non-scaling-stroke"
				use:drawIn={{ delay: 300, duration: 1200 }}
			></path>
			<path
				d={linePath(equityCurve, W, H, opts)}
				stroke="var(--ls-status-positive)"
				stroke-width="1.75"
				stroke-linejoin="round"
				vector-effect="non-scaling-stroke"
				use:drawIn={{ duration: 1200 }}
			></path>
		</svg>

		<span
			class="dd-note num absolute whitespace-nowrap pl-2 text-[0.625rem]"
			style={`left:${(drawdownTo / W) * 100}%; top:4%; color: var(--ls-emphasis-strong)`}
		>
			Max drawdown −18.6%
		</span>
	</div>
	</div>

	<div class="ml-8 mt-2 flex justify-between">
		{#each curveMonths as month (month)}
			<span class="label">{month}</span>
		{/each}
	</div>
</div>

<!-- Rows 9 and 10 — one measure per cell -->
{#each performance as metric, i (metric.label)}
	<div class="p-5 sm:p-7 lg:p-9" use:motionReveal={{ delay: (i % 3) * 100 }}>
		<p class="label">{metric.label}</p>
		<p class="figure mt-2.5 text-[1.375rem] leading-none text-ink">{metric.value}</p>
		<p class="mt-1.5 text-[0.75rem] text-ink-3">{metric.note}</p>
	</div>
{/each}

<!-- Row 11 — the ledger, full span -->
<div class="p-5 sm:p-7 lg:col-span-3 lg:p-9" use:motionReveal>
	<div class="flex flex-wrap items-baseline justify-between gap-3">
		<p class="label">Trade history · last 5 fills</p>
		<p class="label">Illustrative</p>
	</div>

	<table class="mt-4 w-full border-collapse text-left">
		<thead>
			<tr class="border-y border-hairline">
				<th scope="col" class="label py-2.5 pr-3 font-normal">Filled</th>
				<th scope="col" class="label hidden px-3 py-2.5 font-normal sm:table-cell">Side</th>
				<th scope="col" class="label px-3 py-2.5 font-normal">Symbol</th>
				<th scope="col" class="label hidden px-3 py-2.5 text-right font-normal sm:table-cell">Qty</th>
				<th scope="col" class="label px-3 py-2.5 text-right font-normal">Price</th>
				<th scope="col" class="label py-2.5 pl-3 text-right font-normal">Realised</th>
			</tr>
		</thead>
		<tbody>
			{#each trades as trade (trade.date + trade.time + trade.symbol)}
				<tr class="border-b border-hairline">
					<td class="num py-3 pr-3 text-[0.8125rem] text-ink-2">
						{trade.date}<span class="text-ink-3"> {trade.time}</span>
					</td>
					<td class="hidden px-3 py-3 sm:table-cell">
						<span
							class="num text-[0.75rem] uppercase tracking-wider"
							style={`color: var(${trade.side === 'Buy' ? '--ls-content-secondary' : '--ls-content-muted'})`}
						>
							{trade.side}
						</span>
					</td>
					<td class="px-3 py-3">
						<span class="num block text-[0.8125rem] font-medium text-ink">{trade.symbol}</span>
						<span class="num block text-[0.6875rem] text-ink-3 sm:hidden">
							{trade.side.toUpperCase()} {trade.qty}
						</span>
					</td>
					<td class="num hidden px-3 py-3 text-right text-[0.8125rem] text-ink-2 sm:table-cell">
						{trade.qty}
					</td>
					<td class="num px-3 py-3 text-right text-[0.8125rem] text-ink-2">{trade.price}</td>
					<td
						class="num py-3 pl-3 text-right text-[0.8125rem]"
						style={trade.realized
							? 'color: var(--ls-status-positive)'
							: 'color: var(--ls-content-muted)'}
					>
						{trade.realized
							? `+${trade.realized.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
							: '—'}
					</td>
			</tr>
		{/each}
		</tbody>
	</table>
</div>

<style>
	/* Staged after the line-draw: the drawdown wash fades in once the
	   curves finish, then the annotation lifts into place. */
	.dd-rect {
		opacity: 0;
		transition: opacity 650ms ease 1550ms;
	}
	.dd-note {
		opacity: 0;
		transition:
			opacity 500ms ease 1850ms,
			transform 500ms cubic-bezier(0.22, 1, 0.36, 1) 1850ms;
		transform: translateY(5px);
	}
	:global(.drawn) .dd-rect {
		opacity: 1;
	}
	:global(.drawn) .dd-note {
		opacity: 1;
		transform: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.dd-rect,
		.dd-note {
			opacity: 1;
			transform: none;
			transition: none;
		}
	}
</style>
