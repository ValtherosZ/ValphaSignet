<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import Crosshair from '@lucide/svelte/icons/crosshair';
	import BrainCircuit from '@lucide/svelte/icons/brain-circuit';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import GlowCard from '$lib/components/magic/GlowCard.svelte';
	import TextReveal from '$lib/components/magic/TextReveal.svelte';

	const features = [
		{
			icon: Crosshair,
			grad: 'grad-1',
			title: 'Real-time Tracking',
			body: 'Live quotes, cost basis, P&L, and trade markers — all streaming, zero refresh.',
			span: 'lg:col-span-2'
		},
		{
			icon: BrainCircuit,
			grad: 'grad-3',
			title: 'AI Insights',
			body: 'Llama 3.3 70B explains why your stock moved — in plain English.',
			span: ''
		},
		{
			icon: BellRing,
			grad: 'grad-4',
			title: 'Smart Alerts',
			body: 'Price, RSI, big-move alerts via in-app, email & LINE push.',
			span: 'lg:col-span-2'
		}
	];
</script>

<section id="features" class="px-6 py-24">
	<div class="mx-auto max-w-6xl">
		<div use:motionReveal class="mx-auto mb-14 max-w-2xl text-center">
			<span class="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--ls-accent)]">
				Everything you need
			</span>
			<TextReveal
				text="Track. Understand. Alert."
				class="mt-3 block font-display text-4xl font-bold text-[var(--ls-text)] md:text-5xl"
			/>
		</div>

		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
			{#each features as feature, i}
				<div use:motionReveal={{ delay: i * 120 }} class={feature.span}>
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
