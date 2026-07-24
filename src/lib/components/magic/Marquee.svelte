<script lang="ts">
	/**
	 * Infinite scrolling marquee strip. Zero dependencies — pure CSS animation.
	 * Pauses on hover.
	 */
	let {
		items,
		reverse = false,
		class: className = ''
	}: {
		items: { symbol: string; change: number }[];
		reverse?: boolean;
		class?: string;
	} = $props();
</script>

<div class="marquee-strip relative flex overflow-hidden {className}">
	<div class="marquee-track flex shrink-0 items-center gap-6 {reverse ? 'marquee-reverse' : ''}">
		{#each items as item (item.symbol)}
			<span class="flex items-center gap-1.5 whitespace-nowrap text-sm">
				<span class="font-semibold text-[var(--ls-text)]">{item.symbol}</span>
				<span class="tabular-nums {item.change >= 0 ? 'text-emerald-500' : 'text-red-500'}">
					{item.change >= 0 ? '+' : ''}{item.change.toFixed(2)}%
				</span>
			</span>
			<span class="text-[var(--ls-text-muted)]">·</span>
		{/each}
	</div>
	<div class="marquee-track flex shrink-0 items-center gap-6 {reverse ? 'marquee-reverse' : ''}" aria-hidden="true">
		{#each items as item (item.symbol)}
			<span class="flex items-center gap-1.5 whitespace-nowrap text-sm">
				<span class="font-semibold text-[var(--ls-text)]">{item.symbol}</span>
				<span class="tabular-nums {item.change >= 0 ? 'text-emerald-500' : 'text-red-500'}">
					{item.change >= 0 ? '+' : ''}{item.change.toFixed(2)}%
				</span>
			</span>
			<span class="text-[var(--ls-text-muted)]">·</span>
		{/each}
	</div>
</div>

<style>
	.marquee-track {
		animation: marquee-scroll 30s linear infinite;
	}
	.marquee-strip:hover .marquee-track {
		animation-play-state: paused;
	}
	.marquee-reverse {
		animation-direction: reverse;
	}
	@keyframes marquee-scroll {
		from { transform: translateX(0); }
		to { transform: translateX(-100%); }
	}
</style>
