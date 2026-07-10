<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import Crosshair from '@lucide/svelte/icons/crosshair';
	import Activity from '@lucide/svelte/icons/activity';
	import PieChart from '@lucide/svelte/icons/pie-chart';
	import MapPin from '@lucide/svelte/icons/map-pin';

	const features = [
		{
			icon: Crosshair,
			grad: 'grad-1',
			title: 'Position Tracking',
			body: 'See every holding across your portfolio update the instant a quote ticks — cost basis, quantity, and live value in one view.'
		},
		{
			icon: Activity,
			grad: 'grad-2',
			title: 'Real-time Quotes',
			body: 'Streaming prices with bid/ask spreads, daily change, and volume — no refresh button, no stale snapshots.'
		},
		{
			icon: PieChart,
			grad: 'grad-3',
			title: 'P&L Analytics',
			body: 'Unrealized and realized gains broken down per position, per day, and against your benchmarks — exportable to CSV.'
		},
		{
			icon: MapPin,
			grad: 'grad-4',
			title: 'Trade Markers',
			body: 'Every buy and sell pinned on the price chart, so you can review your entries, exits, and timing at a glance.'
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
				Built for traders who track every detail
			</h2>
			<p class="mt-4 text-lg text-[var(--ls-text-secondary)]">
				Four core capabilities, wired together so your portfolio tells one coherent story.
			</p>
		</div>

		<div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
			{#each features as feature, i}
				<div
					use:motionReveal={{ delay: i * 120 }}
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
				</div>
			{/each}
		</div>
	</div>
</section>
