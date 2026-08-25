<script lang="ts">
	import { alertRules } from '$lib/data/portfolio';
	import Target from '@lucide/svelte/icons/target';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import Radio from '@lucide/svelte/icons/radio';
	import StockLogo from '$lib/components/StockLogo.svelte';

	let { class: className = '' }: { class?: string } = $props();

	const kindIcon: Record<string, typeof Target> = {
		'Price target': Target,
		RSI: TrendingUp,
		'Big move': Radio
	};
</script>

<div class="mock overflow-hidden {className}">
	<div class="mock-head">
		<div class="flex items-center gap-2">
			<span class="label text-ink-2">Alert rules</span>
			<span class="num text-[0.6875rem] text-ink-3">{alertRules.length} active</span>
		</div>
		<span class="label">Illustrative</span>
	</div>

	<ul>
		{#each alertRules as rule (rule.symbol + rule.condition)}
			{@const RuleIcon = kindIcon[rule.kind]}
			<li
				class="flex items-center gap-3 border-b border-hairline px-3 py-2.5 last:border-0"
				style={rule.state === 'triggered'
					? 'box-shadow: inset 2px 0 0 var(--ls-emphasis)'
					: undefined}
			>
				<RuleIcon
					size={14}
					class={rule.state === 'triggered' ? 'text-emphasis' : 'text-ink-3'}
				/>

				<div class="min-w-0 flex-1">
					<p class="flex items-baseline gap-2">
						<StockLogo symbol={rule.symbol} size="xs" class="!mr-0 self-center" />
						<span class="num text-[0.8125rem] font-medium text-ink">{rule.symbol}</span>
						<span class="num truncate text-[0.75rem] text-ink-2">{rule.condition}</span>
					</p>
					<p class="label mt-0.5 normal-case tracking-normal">
						{rule.kind} · {rule.channels.join(', ')}
					</p>
				</div>

				<span class="num hidden text-[0.75rem] text-ink-3 sm:block">{rule.reading}</span>

				{#if rule.state === 'triggered'}
					<span
						class="num shrink-0 rounded-[2px] px-1.5 py-0.5 text-[0.625rem] uppercase tracking-wider"
						style="background: color-mix(in srgb, var(--ls-emphasis) 16%, transparent); color: var(--ls-emphasis-strong)"
					>
						Fired {rule.firedAt}
					</span>
				{:else}
					<span
						class="num shrink-0 rounded-[2px] bg-surface-2 px-1.5 py-0.5 text-[0.625rem] uppercase tracking-wider text-ink-3"
					>
						Armed
					</span>
				{/if}
			</li>
		{/each}
	</ul>

	<p class="border-t border-hairline px-3 py-2 text-[0.75rem] text-ink-3">
		Rules evaluate continuously while a market is open. Only a crossing sends a notification — no
		repeat while the condition stays true. Fundamentals alerts (RSI, P/E) are an Investor feature.
	</p>
</div>
