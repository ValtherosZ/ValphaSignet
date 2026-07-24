<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import Crosshair from '@lucide/svelte/icons/crosshair';
	import Activity from '@lucide/svelte/icons/activity';
	import PieChart from '@lucide/svelte/icons/pie-chart';
	import MapPin from '@lucide/svelte/icons/map-pin';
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
			body: 'Every holding updates the instant a quote ticks — cost basis, quantity, and live P&L in one view.'
		},
		{
			icon: Activity,
			grad: 'grad-2',
			title: 'Real-time Quotes',
			body: 'True WebSocket streaming — prices, spreads, and volume with zero refresh buttons.'
		},
		{
			icon: BrainCircuit,
			grad: 'grad-3',
			title: 'AI Insights',
			body: 'Llama 3.3 70B analyzes the news and explains why your stock moved — in plain English.'
		},
		{
			icon: BellRing,
			grad: 'grad-4',
			title: 'Smart Alerts',
			body: '7 metrics × 7 operators. Get notified via in-app, email, or LINE push with rich Flex Bubble.'
		},
		{
			icon: TrendingDown,
			grad: 'grad-1',
			title: 'Big-Move Detection',
			body: 'Auto-watches all holdings — alerts you instantly when any stock moves 2%+ in a day.'
		},
		{
			icon: PieChart,
			grad: 'grad-2',
			title: 'Pro Analytics',
			body: 'Sharpe ratio, max drawdown, win rate, and benchmark vs SPY — exportable to CSV.'
		},
		{
			icon: CalendarDays,
			grad: 'grad-3',
			title: 'Earnings & Economic Calendar',
			body: 'Track upcoming earnings, CPI, rate decisions, and high-impact economic events.'
		},
		{
			icon: MapPin,
			grad: 'grad-4',
			title: 'Trade Markers',
			body: 'Every buy and sell pinned on the chart — review your entries, exits, and timing at a glance.'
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

		<div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
			{#each features as feature, i}
				<div use:motionReveal={{ delay: (i % 4) * 80 }}>
				<GlowCard
					class="glass-card group rounded-2xl p-7 transition-transform duration-300 hover:-translate-y-1"
				>
					<div
						class="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-xl {feature.grad} text-white shadow-lg"
					>
						<feature.icon size={22} />
					</div>
					<h3 class="mb-2 font-display text-lg font-semibold text-[var(--ls-text)]">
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
