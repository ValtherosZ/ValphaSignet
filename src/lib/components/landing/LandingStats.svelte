<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import Zap from '@lucide/svelte/icons/zap';
	import Brain from '@lucide/svelte/icons/brain-circuit';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Bitcoin from '@lucide/svelte/icons/bitcoin';

	const stats = [
		{ icon: Zap, label: 'Fast live quotes', sub: 'Edge-cached, refreshed in seconds' },
		{ icon: Brain, label: 'AI Insights', sub: 'AI explains the moves in plain English' },
		{ icon: MessageCircle, label: 'LINE + Email alerts', sub: 'Instant push notifications' },
		{ icon: Bitcoin, label: 'Multi-market', sub: 'Stocks, ETFs & crypto' }
	];
</script>

<section class="px-6 pb-16">
	<div
		use:motionReveal
		class="mx-auto grid max-w-6xl gap-px overflow-hidden rounded-2xl border border-[var(--ls-border)] bg-[var(--ls-border)] sm:grid-cols-2 lg:grid-cols-4"
	>
		{#each stats as stat, i}
			{@const Icon = stat.icon}
			<div
				class="flex items-center gap-3 bg-[var(--ls-card)] px-5 py-4 transition-colors hover:bg-[var(--ls-bg)]"
			>
				<span
					class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--ls-accent)]/10 text-[var(--ls-accent-3)]"
					style="transition-delay: {i * 50}ms"
				>
					<Icon size={18} />
				</span>
				<div>
					<p class="text-sm font-semibold text-[var(--ls-text)]">{stat.label}</p>
					<p class="text-xs text-[var(--ls-text-muted)]">{stat.sub}</p>
				</div>
			</div>
		{/each}
	</div>
</section>
