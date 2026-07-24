<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import Crosshair from '@lucide/svelte/icons/crosshair';
	import Activity from '@lucide/svelte/icons/activity';
	import PieChart from '@lucide/svelte/icons/pie-chart';
	import BrainCircuit from '@lucide/svelte/icons/brain-circuit';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import GlowCard from '$lib/components/magic/GlowCard.svelte';

	const features = [
		{
			icon: Crosshair,
			grad: 'grad-1',
			title: 'Position Tracking',
			body: 'Live cost basis, quantity, and P&L for every holding.',
			span: 'lg:col-span-2'
		},
		{
			icon: Activity,
			grad: 'grad-2',
			title: 'Real-time Quotes',
			body: 'WebSocket streaming — no refresh, no stale data.',
			span: 'lg:col-span-2'
		},
		{
			icon: BrainCircuit,
			grad: 'grad-3',
			title: 'AI Insights',
			body: 'AI explains why your stock moved.',
			span: ''
		},
		{
			icon: BellRing,
			grad: 'grad-4',
			title: 'Smart Alerts',
			body: 'Price, RSI, P/E → in-app, email & LINE.',
			span: 'lg:col-span-2'
		},
		{
			icon: TrendingDown,
			grad: 'grad-1',
			title: 'Big-Move Detection',
			body: 'Auto-alerts when any stock moves 2%+.',
			span: ''
		},
		{
			icon: PieChart,
			grad: 'grad-2',
			title: 'Pro Analytics',
			body: 'Sharpe, drawdown, win rate, vs SPY.',
			span: 'lg:col-span-2'
		},
		{
			icon: CalendarDays,
			grad: 'grad-3',
			title: 'Calendar',
			body: 'Earnings + economic events in one view.',
			span: 'lg:col-span-2'
		}
	];
</script>

<section id="features" class="px-6 py-32">
	<div class="mx-auto max-w-6xl">
		<div use:motionReveal class="mx-auto mb-16 max-w-2xl text-center">
			<span class="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--ls-accent)]">
				Everything you need
			</span>
			<h2 class="mt-3 font-display text-4xl font-bold text-[var(--ls-text)] md:text-5xl">
				Built for serious tracking
			</h2>
			<p class="mt-4 text-lg text-[var(--ls-text-secondary)]">
				Eight core capabilities — from real-time quotes to AI-powered market analysis.
			</p>
		</div>

		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
			{#each features as feature, i}
				<div use:motionReveal={{ delay: (i % 4) * 80 }} class={feature.span}>
				<GlowCard
					class="glass-card group h-full rounded-2xl p-6 transition-transform duration-300 hover:-translate-y-1"
				>
					<div
						class="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl {feature.grad} text-white shadow-lg"
					>
						<feature.icon size={20} />
					</div>
					<h3 class="mb-1.5 font-display text-base font-semibold text-[var(--ls-text)]">
						{feature.title}
					</h3>
					<p class="text-sm leading-relaxed text-[var(--ls-text-secondary)]">
						{feature.body}
					</p>
				</GlowCard>
				</div>
			{/each}
		</div>
	</div>
</section>
