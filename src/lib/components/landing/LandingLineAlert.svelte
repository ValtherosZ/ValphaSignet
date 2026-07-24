<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import TextReveal from '$lib/components/magic/TextReveal.svelte';
	import { scaleReveal } from '$lib/actions/scale-reveal';
	import { Show, SignUpButton } from 'svelte-clerk';
</script>

<section class="px-6 py-24">
	<div class="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2">
		<!-- Left: Text -->
		<div use:motionReveal>
			<span class="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--ls-accent)]">
				LINE OA Alerts
			</span>
			<TextReveal
				text="Get alerts on LINE with rich charts"
				class="mt-3 block font-display text-3xl font-bold text-[var(--ls-text)] md:text-4xl"
			/>
			<p class="mt-4 text-lg text-[var(--ls-text-secondary)]">
				When a stock hits your target, you don't just get a text — you get a full Flex Bubble
				with price, daily change, sparkline chart, and AI insight explaining the move.
				Delivered straight to your LINE messenger.
			</p>
			<ul class="mt-6 space-y-3">
				{#each ['Flex Bubble with sparkline chart', 'AI insight in every alert', 'Email + in-app fallback channels'] as point}
					<li class="flex items-center gap-3 text-sm text-[var(--ls-text-secondary)]">
						<span class="flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--ls-accent)]/15 text-[var(--ls-accent-3)]">
							<ArrowRight size={12} />
						</span>
						{point}
					</li>
				{/each}
			</ul>
		</div>

		<!-- Right: LINE mockup -->
		<div use:scaleReveal class="flex justify-center">
			<div class="w-full max-w-sm">
				<!-- Phone frame -->
				<div class="rounded-[2rem] border-2 border-[var(--ls-border)] bg-[var(--ls-card)] p-4 shadow-2xl">
					<!-- LINE header -->
					<div class="mb-3 flex items-center gap-2 border-b border-[var(--ls-border)] pb-2">
						<div class="flex size-8 items-center justify-center rounded-lg bg-green-500 text-white">
							<MessageCircle size={16} />
						</div>
						<span class="text-sm font-semibold text-[var(--ls-text)]">ValphaSignet</span>
						<span class="ml-auto text-[10px] text-[var(--ls-text-muted)]">now</span>
					</div>

					<!-- Flex Bubble mockup -->
					<div class="overflow-hidden rounded-xl bg-[#0d9488]">
						<div class="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white/80">
							NVDA · Price Alert
						</div>
						<div class="rounded-t-xl bg-[#0f172a] p-4">
							<div class="flex items-start justify-between">
								<div>
									<span class="text-lg font-bold text-white">NVDA</span>
									<span class="ml-2 text-xs text-slate-400">NVIDIA Corp</span>
								</div>
								<div class="text-right">
									<div class="text-xl font-bold text-white">$207.37</div>
									<div class="text-sm font-semibold text-red-400">▼ -2.21%</div>
								</div>
							</div>

							<!-- Sparkline mockup -->
							<div class="mt-3 flex h-16 items-end gap-1">
								{#each [40, 55, 48, 62, 58, 70, 65, 72, 68, 60, 52, 45, 38] as h}
									<div
										class="flex-1 rounded-t bg-gradient-to-t from-red-500/60 to-red-400"
										style="height: {h}%"
									></div>
								{/each}
							</div>

							<!-- AI Insight -->
							<div class="mt-3 rounded-lg bg-slate-800 p-3">
								<span class="inline-block rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-400">AI</span>
								<p class="mt-1.5 text-xs leading-relaxed text-slate-300">
									NVDA likely declined on profit-taking after recent gains. Semiconductor sector broadly weak ahead of ECB rate decision.
								</p>
							</div>

							<!-- Condition -->
							<div class="mt-2 flex items-center justify-between text-xs">
								<span class="text-slate-400">crossed below $210.00</span>
								<span class="rounded bg-slate-700 px-2 py-0.5 text-[10px] text-slate-300">View →</span>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
</section>
