<script lang="ts">
	import { Show, SignUpButton } from 'svelte-clerk';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { t } from '$lib/i18n';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import PriceChart from './mock/PriceChart.svelte';
	import ToastPop from './mock/ToastPop.svelte';

	const auth = useAuth();

	// If ClerkJS fails to load, fall back to plain links after 15s.
	let clerkFailed = $state(false);
	$effect(() => {
		if (auth.isLoaded) return;
		const timer = setTimeout(() => {
			if (!auth.isLoaded) clerkFailed = true;
		}, 15000);
		return () => clearTimeout(timer);
	});
</script>

<section id="top" class="overflow-clip">
	<div class="mx-auto max-w-[86rem] px-5 sm:px-8">
		<div
			class="grid items-center gap-x-16 gap-y-14 py-20 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1fr)] lg:py-28"
		>
			<div use:motionReveal>
				<h1 class="text-[2.5rem] font-semibold leading-[1.04] text-ink sm:text-[3.25rem] lg:text-[3.6rem]">
					{$t('landing.hero.title')} <span class="text-ink-3">{$t('landing.hero.title2')}</span>
				</h1>

				<p class="mt-6 max-w-[34rem] text-[1.0625rem] leading-relaxed text-ink-2">
					{$t('landing.hero.sub')}
				</p>

				<div class="mt-8 flex flex-wrap items-center gap-3">
					{#if clerkFailed}
						<a href="/signup" class="btn btn-primary">{$t('landing.hero.startFree')} <ArrowRight size={15} /></a>
					{:else}
						<Show when="signed-out">
							<SignUpButton class="btn btn-primary">{$t('landing.hero.startFree')} <ArrowRight size={15} /></SignUpButton>
							{#snippet fallback()}
								<a href="/dashboard" class="btn btn-primary">{$t('landing.nav.dashboard')}</a>
							{/snippet}
						</Show>
					{/if}
					<a href="#watch" class="btn btn-quiet">{$t('landing.hero.seeIt')}</a>
				</div>
			</div>

			<!-- Staged artifact: the chart card sits on the page itself, styled
			     exactly like the watchlist page's chart card. In-app notification
			     toasts float around it — target hit, the AI "Likely:" reason,
			     and the LINE delivery — one story, three surfaces. -->
			<div class="relative" use:motionReveal={{ delay: 150 }}>
				<PriceChart />
				<div class="pointer-events-none absolute inset-0" aria-hidden="true">
					<div class="toast-float absolute -top-4 right-0 lg:-right-6" style="--i:0" use:motionReveal={{ delay: 450 }}>
						<ToastPop
							kind="alert"
							title="NVDA · 208.48"
							description="Target reached — price cleared your armed level of 190.00."
							time="Now"
						/>
					</div>
					<div class="toast-float absolute bottom-14 -left-4 lg:-left-12" style="--i:1" use:motionReveal={{ delay: 700 }}>
						<ToastPop
							kind="insight"
							title="Likely: why it moved"
							description="ASML guided Q3 above consensus — two target raises since 12 Aug."
						/>
					</div>
					<div class="toast-float absolute -bottom-4 right-8 lg:right-2" style="--i:2" use:motionReveal={{ delay: 950 }}>
						<ToastPop
							kind="line"
							title="LINE · delivered"
							description="Alert pushed to your LINE the moment it fired."
							time="14:32"
						/>
					</div>
				</div>
			</div>
		</div>
	</div>
</section>

<style>
	/* After the staggered entrance settles, the toasts drift gently —
	   sells the "something is watching" feel without stealing attention.
	   Starts only after the last entrance (~1.5s). */
	@keyframes toast-drift {
		from {
			transform: translateY(0);
		}
		to {
			transform: translateY(-7px);
		}
	}
	.toast-float {
		animation: toast-drift 5s ease-in-out infinite alternate;
		animation-delay: calc(1.6s + var(--i) * 0.9s);
	}
	@media (prefers-reduced-motion: reduce) {
		.toast-float {
			animation: none;
		}
	}
</style>
