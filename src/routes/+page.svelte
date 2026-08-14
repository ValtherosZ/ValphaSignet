<script lang="ts">
	import LandingBackground from '$lib/components/landing/LandingBackground.svelte';
	import LandingNav from '$lib/components/landing/LandingNav.svelte';
	import LandingHero from '$lib/components/landing/LandingHero.svelte';
	import LandingStats from '$lib/components/landing/LandingStats.svelte';
	import LandingFeatures from '$lib/components/landing/LandingFeatures.svelte';
	import LandingMarketTable from '$lib/components/landing/LandingMarketTable.svelte';
	import LandingShowcase from '$lib/components/landing/LandingShowcase.svelte';
	import LandingNotificationShowcase from '$lib/components/landing/LandingNotificationShowcase.svelte';
	import LandingLineAlert from '$lib/components/landing/LandingLineAlert.svelte';
	import LandingAIBriefing from '$lib/components/landing/LandingAIBriefing.svelte';
	import LandingCTA from '$lib/components/landing/LandingCTA.svelte';
	import LandingSecurity from '$lib/components/landing/LandingSecurity.svelte';
	import LandingFooter from '$lib/components/landing/LandingFooter.svelte';
	import Marquee from '$lib/components/magic/Marquee.svelte';
	import { tickerItems } from '$lib/data/mock-market';
</script>

<svelte:head>
	<title>ValphaSignet — Real-time Portfolio Tracking</title>
	<meta
		name="description"
		content="Track every stock you own with real-time quotes, AI market insights, and instant LINE + email alerts. Free portfolio tracker with pro analytics."
	/>
</svelte:head>

<div class="landing-theme">
	<LandingBackground />
	<div class="relative z-10">
		<LandingNav />
		<main>
			<LandingHero />
			<div class="relative z-10 border-y border-[var(--ls-border)] bg-[var(--ls-card)]/50 py-3">
				<Marquee items={tickerItems} />
			</div>
			<LandingStats />
			<LandingFeatures />
			<LandingMarketTable />
			<LandingShowcase />
			<LandingNotificationShowcase />
			<LandingLineAlert />
			<LandingAIBriefing />
			<LandingSecurity />
			<LandingCTA />
		</main>
		<LandingFooter />
	</div>
</div>
