<script lang="ts">
	import { positions } from '$lib/data/portfolio';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import FileText from '@lucide/svelte/icons/file-text';
	import Sparkline from './Sparkline.svelte';

	let { class: className = '' }: { class?: string } = $props();

	const drivers = [
		{
			text: 'Semiconductors led the tape after ASML guided Q3 revenue above consensus. Your semi weight is 32.5% of the portfolio.',
			source: 'ASML Q2 release · 07:20'
		},
		{
			text: 'Treasury yields eased 6 bp after the CPI print came in line, which is the likely support under VOO.',
			source: 'BLS CPI · 19:30 prev.'
		},
		{
			text: 'BTC held above 93,000 on steady spot ETF inflows; no position-level threshold was crossed overnight.',
			source: '3 headlines · 06:05'
		}
	];

	const focus = positions.filter((p) => ['NVDA', 'TSM'].includes(p.symbol));
</script>

<article class="mock overflow-hidden {className}">
	<div class="mock-head">
		<div class="flex items-center gap-2">
			<Sparkles size={13} class="text-action" />
			<span class="label text-ink-2">Daily briefing</span>
			<span class="num text-[0.6875rem] text-ink-3">14 Aug · 08:00 ICT</span>
		</div>
		<span class="label">Illustrative</span>
	</div>

	<div class="px-4 py-3.5">
		<p class="text-[0.875rem] leading-relaxed text-ink-2">
			<span class="text-ink">Your portfolio opened up 1.30%</span>, driven almost entirely by NVDA and
			BTC. Six of seven positions are inside their normal daily range; TSM is the one holding giving
			ground.
		</p>
	</div>

	<div class="border-t border-hairline">
		<p class="label px-4 pb-2 pt-3">Key drivers</p>
		<ul class="px-4 pb-3.5">
			{#each drivers as driver (driver.source)}
				<li class="border-t border-hairline py-2.5 first:border-0 first:pt-0">
					<p class="text-[0.8125rem] leading-relaxed text-ink-2">{driver.text}</p>
					<p class="mt-1 flex items-center gap-1.5">
						<FileText size={11} class="text-ink-3" />
						<span class="num text-[0.6875rem] text-ink-3">{driver.source}</span>
					</p>
				</li>
			{/each}
		</ul>
	</div>

	<div class="border-t border-hairline">
		<p class="label px-4 pb-2 pt-3">Holdings in focus</p>
		<ul class="pb-1">
			{#each focus as p (p.symbol)}
				<li class="flex items-center gap-3 border-t border-hairline px-4 py-2.5">
					<span class="num w-14 text-[0.8125rem] font-medium text-ink">{p.symbol}</span>
					<Sparkline
						values={p.spark}
						tone={p.dayPct >= 0 ? 'positive' : 'negative'}
						width={80}
						height={20}
					/>
					<span
						class="num w-16 text-[0.8125rem]"
						style={`color: var(${p.dayPct >= 0 ? '--ls-status-positive' : '--ls-status-negative'})`}
					>
						{p.dayPct >= 0 ? '+' : '−'}{Math.abs(p.dayPct).toFixed(2)}%
					</span>
					<span class="hidden flex-1 truncate text-[0.75rem] text-ink-3 sm:block">
						{p.symbol === 'NVDA'
							? 'Cleared your 178.00 target at 14:32'
							: 'Down on a sector rotation, no rule armed near here'}
					</span>
				</li>
			{/each}
		</ul>
	</div>

	<p class="border-t border-hairline px-4 py-2.5 text-[0.75rem] leading-relaxed text-ink-3">
		Explanations are generated from filings and headlines published before 08:00 and are interpretive,
		not investment advice. Every claim links to the source it came from.
	</p>
</article>
