<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';

	const showcases = [
		{
			href: '/dashboard',
			grad: 'grad-1',
			label: 'Command center',
			title: 'Portfolio Dashboard',
			body: 'Your full net worth, allocation, and top movers in one glance.'
		},
		{
			href: '/trade-history',
			grad: 'grad-2',
			label: 'Audit trail',
			title: 'Trade History',
			body: 'Every fill, timestamped and filterable, with running P&L.'
		},
		{
			href: '/analytics',
			grad: 'grad-3',
			label: 'Insights',
			title: 'Performance Analytics',
			body: 'Sharpe, drawdown, win rate, and benchmark-relative returns.'
		},
		{
			href: '/news',
			grad: 'grad-4',
			label: 'Stay informed',
			title: 'Market News',
			body: 'Headline feed and filings tagged to the tickers you hold.'
		}
	];
</script>

<section id="showcase" class="px-6 py-32">
	<div class="mx-auto max-w-6xl">
		<div use:motionReveal class="mx-auto mb-16 max-w-2xl text-center">
			<span class="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--ls-accent-3)]">
				One workspace
			</span>
			<h2 class="mt-3 font-display text-4xl font-bold text-[var(--ls-text)] md:text-5xl">
				A surface for every decision
			</h2>
			<p class="mt-4 text-lg text-[var(--ls-text-secondary)]">
				Jump straight from the landing page into the tools you use daily.
			</p>
		</div>

		<div class="grid gap-6 md:grid-cols-2">
			{#each showcases as item, i}
				<a
					use:motionReveal={{ delay: i * 100 }}
					href={item.href}
					class="glass-card group relative overflow-hidden rounded-2xl"
				>
					<div class="h-40 w-full {item.grad} opacity-90 transition-transform duration-500 group-hover:scale-105"></div>
					<div class="p-7">
						<span class="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--ls-text-muted)]">
							{item.label}
						</span>
						<div class="mt-2 flex items-center justify-between">
							<h3 class="font-display text-2xl font-bold text-[var(--ls-text)]">{item.title}</h3>
							<ArrowUpRight
								size={20}
								class="text-[var(--ls-text-secondary)] transition-all duration-300 group-hover:translate-x-1 group-hover:-translate-y-1 group-hover:text-[var(--ls-text)]"
							/>
						</div>
						<p class="mt-2 text-sm text-[var(--ls-text-secondary)]">{item.body}</p>
					</div>
				</a>
			{/each}
		</div>
	</div>
</section>
