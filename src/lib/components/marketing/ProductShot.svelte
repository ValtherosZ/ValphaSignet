<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import { t } from '$lib/i18n';
</script>

<!--
	One full-breath section: the real app screenshot, framed in glass, nothing
	else competing for attention. Replaced the scrolling ticker strip — a
	decorative loop traded for a static product truth (DESIGN.md motion rules:
	reveal-on-scroll only, no infinite animations).
-->
<section class="relative border-y border-hairline bg-surface/40 py-20 md:py-28">
	<div class="mx-auto max-w-6xl px-4 text-center sm:px-6">
		<div use:motionReveal>
			<p class="text-xs font-medium uppercase tracking-[0.2em] text-ink-3">
				{$t('landing.shot.eyebrow')}
			</p>
			<h2 class="mx-auto mt-4 max-w-2xl text-[2rem] font-semibold leading-[1.1] text-ink sm:text-[2.5rem]">
				{$t('landing.shot.title')}
			</h2>
			<p class="mx-auto mt-4 max-w-xl text-[1.0625rem] leading-relaxed text-ink-2">
				{$t('landing.shot.sub')}
			</p>
		</div>

		<div use:motionReveal={{ delay: 150 }} class="mt-12 md:mt-16">
			<div
				class="relative mx-auto max-w-5xl overflow-hidden rounded-xl border border-hairline bg-[var(--ls-card)] shadow-[0_24px_60px_-24px_rgba(0,0,0,0.25)]"
			>
				<img
					src="/og-landing.png"
					alt="ValphaSignet dashboard — holdings, live quotes and alerts on one screen"
					class="block w-full"
					width="1200"
					height="630"
					loading="lazy"
					decoding="async"
				/>
				<!-- Hairline top-glow: restrained, static (no animated orbs). -->
				<div
					class="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[var(--ls-brand-primary)]/50 to-transparent"
					aria-hidden="true"
				></div>
			</div>
		</div>
	</div>
</section>
