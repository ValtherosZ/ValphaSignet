<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import Star from '@lucide/svelte/icons/star';
	import Quote from '@lucide/svelte/icons/quote';

	const testimonials = [
		{
			quote: 'Finally a tracker that updates without me hitting refresh. The live P&L alone changed how I trade.',
			name: 'Marcus T.',
			role: 'Swing Trader',
			initials: 'MT',
			grad: 'grad-1'
		},
		{
			quote: 'The analytics page is killer — Sharpe ratio, drawdown, win rate, all benchmarked against SPY. Better than my broker.',
			name: 'Sarah K.',
			role: 'Portfolio Manager',
			initials: 'SK',
			grad: 'grad-2'
		},
		{
			quote: 'I track 40+ positions across stocks and crypto. ValphaSignet handles it all without breaking a sweat.',
			name: 'David R.',
			role: 'Active Investor',
			initials: 'DR',
			grad: 'grad-3'
		}
	];
</script>

<section class="px-6 py-32">
	<div class="mx-auto max-w-6xl">
		<div use:motionReveal class="mx-auto mb-16 max-w-2xl text-center">
			<span class="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--ls-accent)]">
				Loved by traders
			</span>
			<h2 class="mt-3 font-display text-4xl font-bold text-[var(--ls-text)] md:text-5xl">
				Built for serious tracking
			</h2>
			<p class="mt-4 text-lg text-[var(--ls-text-secondary)]">
				Traders use ValphaSignet to stay on top of every position, every tick.
			</p>
		</div>

		<div class="grid gap-6 md:grid-cols-3">
			{#each testimonials as t, i}
				<div
					use:motionReveal={{ delay: i * 120 }}
					class="glass-card relative rounded-2xl p-7"
				>
					<Quote
						size={28}
						class="absolute right-5 top-5 text-black/5"
						fill="currentColor"
					/>

					<div class="mb-4 flex gap-1">
						{#each Array(5) as _, i (i)}
							<Star size={15} class="text-yellow-400" fill="currentColor" />
						{/each}
					</div>

					<p class="relative z-10 mb-6 text-sm leading-relaxed text-[var(--ls-text-secondary)]">
						"{t.quote}"
					</p>

					<div class="flex items-center gap-3">
						<span
							class="flex h-10 w-10 items-center justify-center rounded-full {t.grad} text-xs font-bold text-white"
						>
							{t.initials}
						</span>
						<div>
							<p class="text-sm font-semibold text-[var(--ls-text)]">{t.name}</p>
							<p class="text-xs text-[var(--ls-text-muted)]">{t.role}</p>
						</div>
					</div>
				</div>
			{/each}
		</div>
	</div>
</section>
