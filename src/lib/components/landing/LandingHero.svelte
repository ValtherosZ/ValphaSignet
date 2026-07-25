<script lang="ts">
	import { animate, stagger } from 'motion';
	import { Show, SignUpButton } from 'svelte-clerk';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import AnimatedGradientText from '$lib/components/magic/AnimatedGradientText.svelte';
	import BorderBeam from '$lib/components/magic/BorderBeam.svelte';
	import LandingHeroPreview from './LandingHeroPreview.svelte';

	let heroSection: HTMLElement;

	const reduce =
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

	$effect(() => {
		if (reduce || !heroSection) return;

		const badge = heroSection.querySelector<HTMLElement>('[data-hero-badge]');
		if (badge) {
			animate(
				badge,
				{ opacity: [0, 1], y: [16, 0] },
				{ duration: 0.6, delay: 0.1, ease: EASE }
			);
		}

		const words = Array.from(
			heroSection.querySelectorAll<HTMLElement>('[data-hero-word]')
		);
		if (words.length) {
			animate(
				words,
				{ opacity: [0, 1], y: [24, 0] },
				{ duration: 0.5, delay: stagger(0.06, { startDelay: 0.25 }), ease: EASE }
			);
		}

		const subtitle = heroSection.querySelector<HTMLElement>('[data-hero-subtitle]');
		if (subtitle) {
			animate(
				subtitle,
				{ opacity: [0, 1], y: [16, 0] },
				{ duration: 0.6, delay: 0.6, ease: EASE }
			);
		}

		const cta = heroSection.querySelector<HTMLElement>('[data-hero-cta]');
		if (cta) {
			animate(
				cta,
				{ opacity: [0, 1], y: [16, 0] },
				{ duration: 0.6, delay: 0.75, ease: EASE }
			);
		}
	});
</script>

<section bind:this={heroSection} class="relative flex min-h-screen items-center px-6 pt-24 md:pt-20">
	<div class="mx-auto grid w-full max-w-7xl items-center gap-12 lg:grid-cols-2">
		<!-- Left: Text -->
		<div class="text-center lg:text-left">
			<div
				data-hero-badge
				class="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--ls-border)] bg-[var(--ls-card)] px-4 py-1.5 text-sm text-[var(--ls-text-secondary)]"
				style="opacity: {reduce ? 1 : 0};"
			>
				<Sparkles size={14} class="text-[var(--ls-accent)]" />
				AI-powered portfolio tracking with real-time alerts
			</div>

			<h1
				class="font-display text-4xl font-bold leading-[1.05] tracking-tight text-[var(--ls-text)] min-[400px]:text-5xl sm:text-6xl"
			>
				<span data-hero-word class="inline-block" style="opacity: {reduce ? 1 : 0};">Track</span>
				<span data-hero-word class="inline-block" style="opacity: {reduce ? 1 : 0};">every</span>
				<span data-hero-word class="inline-block" style="opacity: {reduce ? 1 : 0};">stock</span>
				<br />
				<span data-hero-word class="inline-block" style="opacity: {reduce ? 1 : 0};">you</span>
				<span data-hero-word class="inline-block" style="opacity: {reduce ? 1 : 0};"><AnimatedGradientText class="font-display text-4xl font-bold leading-[1.05] tracking-tight min-[400px]:text-5xl sm:text-6xl">own.</AnimatedGradientText></span>
			</h1>

			<p
				data-hero-subtitle
				class="mx-auto mt-7 max-w-xl text-lg text-[var(--ls-text-secondary)] md:text-xl lg:mx-0"
				style="opacity: {reduce ? 1 : 0};"
			>
				ValphaSignet unifies live quotes, AI market insights, and instant alerts —
				so you always know exactly what your portfolio is doing and why.
			</p>

			<div
				data-hero-cta
				class="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row lg:justify-start"
				style="opacity: {reduce ? 1 : 0};"
			>
				<Show when="signed-out">
					<SignUpButton class="ls-btn ls-btn-primary">
						Start tracking free
						<ArrowRight size={18} />
					</SignUpButton>
					<a href="#features" class="ls-btn ls-btn-secondary">Explore features</a>
					{#snippet fallback()}
						<a href="/dashboard" class="ls-btn ls-btn-primary">
							Go to dashboard
							<ArrowRight size={18} />
						</a>
					{/snippet}
				</Show>
			</div>
		</div>

		<!-- Right: Dashboard mockup -->
		<div class="flex justify-center lg:justify-end">
			<BorderBeam class="shadow-2xl">
				<LandingHeroPreview />
			</BorderBeam>
		</div>
	</div>

	<div class="absolute bottom-8 left-1/2 flex -translate-x-1/2 flex-col items-center gap-3">
		<span class="text-xs uppercase tracking-[0.3em] text-[var(--ls-text-muted)]">Scroll</span>
		<div class="scroll-line"></div>
	</div>
</section>
