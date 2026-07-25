<script lang="ts">
	import { animate } from 'motion';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import TextReveal from '$lib/components/magic/TextReveal.svelte';
	import BorderBeam from '$lib/components/magic/BorderBeam.svelte';
	import AnimatedGradientText from '$lib/components/magic/AnimatedGradientText.svelte';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Mail from '@lucide/svelte/icons/mail';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';

	/**
	 * Animated showcase of the app's 3 notification channels. Auto-rotates a
	 * framed stage through an in-app toast → LINE Flex Bubble → email digest,
	 * cross-fading each slide with Motion One. Pauses on hover, clickable
	 * channel chips jump to a slide. Magic UI: BorderBeam (glowing stage
	 * border) + TextReveal (heading) + AnimatedGradientText (eyebrow).
	 */
	const reduce =
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

	const channels = [
		{ label: 'In-app', icon: TrendingUp },
		{ label: 'LINE', icon: MessageCircle },
		{ label: 'Email', icon: Mail }
	];

	let root: HTMLElement;
	let stage: HTMLElement;

	let index = $state(0);
	let prev = $state(0);
	let paused = $state(false);

	function goTo(next: number): void {
		if (next === index) return;
		prev = index;
		index = next;
	}

	// Crossfade slides + pop the active chip whenever `index` changes.
	$effect(() => {
		if (!root) return;
		const slides = Array.from(root.querySelectorAll<HTMLElement>('[data-slide]'));

		if (reduce) {
			for (const el of slides) el.style.transform = '';
			slides.forEach((el, i) => (el.style.opacity = i === index ? '1' : '0'));
			return;
		}

		const active = slides[index];
		const outgoing = slides[prev];
		if (!active) return;

		// Incoming: fade + lift in.
		active.style.opacity = '0';
		active.style.transform = 'translateY(12px)';
		animate(
			active,
			// @ts-expect-error — `y` is a motion transform shorthand, valid at runtime.
			{ opacity: [0, 1], y: [12, 0] },
			{ duration: 0.45, delay: 0.05, easing: EASE }
		);

		// Outgoing: fade + lift out (skip on first mount where prev === index).
		if (outgoing && outgoing !== active) {
			animate(
				outgoing,
				// @ts-expect-error — `y` is a motion transform shorthand, valid at runtime.
				{ opacity: [1, 0], y: [0, -10] },
				{ duration: 0.35, easing: EASE }
			);
		}

		// Pop the now-active chip.
		const chip = root.querySelector<HTMLElement>(`[data-chip="${index}"]`);
		if (chip) {
			// @ts-expect-error — `scale` is a motion transform shorthand, valid at runtime.
			animate(chip, { scale: [0.92, 1] }, { duration: 0.3, easing: EASE });
		}
	});

	// Auto-advance every 4s; pauses on hover or under reduced-motion.
	$effect(() => {
		if (reduce || paused) return;
		const id = setInterval(() => goTo((index + 1) % channels.length), 4000);
		return () => clearInterval(id);
	});

	const spark = [40, 55, 48, 62, 58, 70, 65, 72, 68, 60, 52, 45, 38];
	const movers = [
		{ s: 'KTOS', pct: '+4.28%', up: true },
		{ s: 'NVDA', pct: '-2.21%', up: false },
		{ s: 'AVGO', pct: '-1.96%', up: false }
	];
</script>

<section id="alerts" class="px-6 py-24">
	<div bind:this={root} class="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2">
		<!-- Left: copy + channel chips -->
		<div use:motionReveal>
			<span class="block text-sm font-semibold uppercase tracking-[0.2em]">
				<AnimatedGradientText>Alerts that find you</AnimatedGradientText>
			</span>
			<TextReveal
				text="One alert, every channel"
				class="mt-3 block font-display text-3xl font-bold text-[var(--ls-text)] md:text-4xl"
			/>
			<p class="mt-4 text-lg text-[var(--ls-text-secondary)]">
				Price targets, RSI, big moves, and daily AI briefings — delivered to the app, your LINE,
				or your inbox. You choose where it lands.
			</p>

			<div class="mt-6 flex flex-wrap gap-2">
				{#each channels as ch, i}
					<button
						data-chip={i}
						type="button"
						onclick={() => goTo(i)}
						aria-label="Show {ch.label} notification"
						aria-pressed={i === index}
						class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors {i === index
							? 'border-[var(--ls-accent)] bg-[var(--ls-accent)]/10 text-[var(--ls-text)]'
							: 'border-[var(--ls-border)] text-[var(--ls-text-secondary)] hover:text-[var(--ls-text)]'}"
					>
						<ch.icon size={14} />
						{ch.label}
					</button>
				{/each}
			</div>
		</div>

		<!-- Right: rotating stage -->
		<div use:motionReveal={{ delay: 120 }} class="flex justify-center">
			<BorderBeam class="w-full max-w-md" colorFrom="#14b8a6" colorTo="#FFAA00">
				<div
					bind:this={stage}
					role="group"
					aria-label="Live notification preview"
					onmouseenter={() => (paused = true)}
					onmouseleave={() => (paused = false)}
					class="relative h-[500px] w-full overflow-hidden"
				>
					<!-- Slide 0: in-app toast -->
					<div
						data-slide
						style="opacity: 1;"
						class="absolute inset-0 flex items-center justify-center px-3"
					>
						<div
							class="w-full max-w-sm rounded-xl border border-[var(--ls-border)] bg-[var(--ls-card)] p-4 shadow-2xl backdrop-blur"
						>
							<div class="mb-3 flex items-center gap-2">
								<span class="size-2 animate-pulse rounded-full bg-emerald-500"></span>
								<span class="text-xs font-semibold text-[var(--ls-text)]">ValphaSignet</span>
								<span class="ml-auto text-[10px] text-[var(--ls-text-muted)]">now</span>
							</div>
							<div class="flex items-start gap-3">
								<span
									class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500"
								>
									<TrendingUp size={18} />
								</span>
								<div class="flex-1">
									<p class="text-sm font-bold text-[var(--ls-text)]">NVDA · Big move</p>
									<p class="text-xs text-[var(--ls-text-secondary)]">
										Surging +4.2% in the last 15 min
									</p>
									<span
										class="mt-2 inline-flex items-center gap-1 rounded-md bg-[var(--ls-accent)] px-2 py-0.5 text-[10px] font-semibold text-white"
									>
										View <ArrowRight size={10} />
									</span>
								</div>
							</div>
						</div>
					</div>

					<!-- Slide 1: LINE Flex Bubble -->
					<div
						data-slide
						style="opacity: 0;"
						class="absolute inset-0 flex items-center justify-center px-3"
					>
						<div
							class="w-full max-w-sm rounded-[2rem] border-2 border-[var(--ls-border)] bg-[var(--ls-card)] p-4 shadow-2xl"
						>
							<div
								class="mb-3 flex items-center gap-2 border-b border-[var(--ls-border)] pb-2"
							>
								<div
									class="flex size-8 items-center justify-center rounded-lg bg-green-500 text-white"
								>
									<MessageCircle size={16} />
								</div>
								<span class="text-sm font-semibold text-[var(--ls-text)]">ValphaSignet</span>
								<span class="ml-auto text-[10px] text-[var(--ls-text-muted)]">now</span>
							</div>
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
									<div class="mt-3 flex h-16 items-end gap-1">
										{#each spark as h}
											<div
												class="flex-1 rounded-t bg-gradient-to-t from-red-500/60 to-red-400"
												style="height: {h}%"
											></div>
										{/each}
									</div>
									<div class="mt-3 rounded-lg bg-slate-800 p-3">
										<span
											class="inline-block rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-400">AI</span
										>
										<p class="mt-1.5 text-xs leading-relaxed text-slate-300">
											NVDA likely declined on profit-taking after recent gains. Semiconductor
											sector broadly weak ahead of ECB rate decision.
										</p>
									</div>
									<div class="mt-2 flex items-center justify-between text-xs">
										<span class="text-slate-400">crossed below $210.00</span>
										<span
											class="rounded bg-slate-700 px-2 py-0.5 text-[10px] text-slate-300">View →</span
										>
									</div>
								</div>
							</div>
						</div>
					</div>

					<!-- Slide 2: email digest -->
					<div
						data-slide
						style="opacity: 0;"
						class="absolute inset-0 flex items-center justify-center px-3"
					>
						<div
							class="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--ls-border)] shadow-2xl"
						>
							<div class="flex items-center gap-2 bg-[#0f172a] px-5 py-3">
								<div
									class="flex size-7 items-center justify-center rounded-lg bg-[var(--ls-accent)] text-[10px] font-bold text-white"
								>
									V
								</div>
								<span class="text-sm font-bold text-white">ValphaSignet</span>
								<span class="ml-auto text-[10px] text-slate-500">Daily Digest</span>
							</div>
							<div class="bg-[#0f172a] p-5">
								<span class="text-[10px] font-bold uppercase tracking-wide text-emerald-400"
									>Daily Digest</span
								>
								<h3 class="mt-1 text-lg font-bold text-white">Jul 25, 2026</h3>
								<p class="text-xs text-slate-400">Your portfolio movers at market close</p>
								<div class="mt-4 rounded-lg bg-[#1e293b] p-4">
									<div class="flex items-center gap-2">
										<span
											class="inline-block rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-400">AI</span
										>
										<span class="text-xs font-bold text-white">Market Briefing</span>
									</div>
									<p class="mt-2 text-xs leading-relaxed text-slate-300">
										US markets declined as the Nasdaq dropped 1.9%, likely driven by
										semiconductor weakness ahead of the ECB rate decision.
									</p>
								</div>
								<div class="mt-3 rounded-lg bg-[#1e293b] p-4">
									<span class="text-[10px] font-bold uppercase tracking-wide text-emerald-400"
										>Top Movers</span
									>
									<div class="mt-2 space-y-2">
										{#each movers as m}
											<div class="flex items-center justify-between text-xs">
												<span class="font-semibold text-white">{m.s}</span>
												<span class="font-medium {m.up ? 'text-emerald-400' : 'text-red-400'}"
													>{m.pct}</span
												>
											</div>
										{/each}
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>
			</BorderBeam>
		</div>
	</div>
</section>
