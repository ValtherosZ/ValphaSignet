<script lang="ts">
	import { Show, SignUpButton } from 'svelte-clerk';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { t } from '$lib/i18n';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import ChartOverlays from './mock/ChartOverlays.svelte';
	import PriceChart from './mock/PriceChart.svelte';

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

			<!-- Staged artifact: the chart lies on the page itself and fades out at
			     the bottom; the only objects are the fragments resting on it, each
			     one a different moment of the same event. -->
			<div class="relative" use:motionReveal={{ delay: 150 }}>
				<PriceChart />
				<ChartOverlays />
			</div>
		</div>
	</div>
</section>
