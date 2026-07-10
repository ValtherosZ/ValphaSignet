<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import Plus from '@lucide/svelte/icons/plus';
	import Activity from '@lucide/svelte/icons/activity';

	const steps = [
		{
			num: '01',
			icon: UserPlus,
			grad: 'grad-1',
			title: 'Create your account',
			body: 'Sign up free with Google or email. No credit card, no setup wizard — you are in within seconds.'
		},
		{
			num: '02',
			icon: Plus,
			grad: 'grad-2',
			title: 'Add your positions',
			body: 'Enter your holdings and cost basis, or start from scratch with a fresh cash balance.'
		},
		{
			num: '03',
			icon: Activity,
			grad: 'grad-3',
			title: 'Track in real time',
			body: 'Watch live quotes stream in, P&L update tick by tick, and alerts fire on the moves that matter.'
		}
	];
</script>

<section class="px-6 py-32">
	<div class="mx-auto max-w-6xl">
		<div use:motionReveal class="mx-auto mb-16 max-w-2xl text-center">
			<span class="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--ls-accent-2)]">
				Get started in minutes
			</span>
			<h2 class="mt-3 font-display text-4xl font-bold text-[var(--ls-text)] md:text-5xl">
				From zero to live tracking in three steps
			</h2>
			<p class="mt-4 text-lg text-[var(--ls-text-secondary)]">
				No spreadsheets, no manual refreshes, no clunky imports. Just sign up and go.
			</p>
		</div>

		<div class="relative grid gap-8 md:grid-cols-3">
			<!-- Arrow connectors (desktop only) -->
			<div class="absolute left-[33%] top-16 hidden h-px w-[8%] bg-gradient-to-r from-[var(--ls-accent)]/40 to-transparent md:block"></div>
			<div class="absolute left-[66%] top-16 hidden h-px w-[8%] bg-gradient-to-r from-[var(--ls-accent-3)]/40 to-transparent md:block"></div>

			{#each steps as step, i}
				{@const Icon = step.icon}
				<div
					use:motionReveal={{ delay: i * 150 }}
					class="glass-card relative rounded-2xl p-8 text-center"
				>
					<span class="absolute right-6 top-6 font-display text-4xl font-bold text-black/5">
						{step.num}
					</span>
					<div
						class="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl {step.grad} shadow-lg"
					>
						<Icon size={22} class="text-white" />
					</div>
					<h3 class="mb-2 font-display text-xl font-bold text-[var(--ls-text)]">
						{step.title}
					</h3>
					<p class="text-sm leading-relaxed text-[var(--ls-text-secondary)]">
						{step.body}
					</p>
				</div>
			{/each}
		</div>
	</div>
</section>
