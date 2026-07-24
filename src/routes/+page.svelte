<script lang="ts">
	import LandingBackground from '$lib/components/landing/LandingBackground.svelte';
	import LandingNav from '$lib/components/landing/LandingNav.svelte';
	import LandingHero from '$lib/components/landing/LandingHero.svelte';
	import LandingStats from '$lib/components/landing/LandingStats.svelte';
	import LandingFeatures from '$lib/components/landing/LandingFeatures.svelte';
	import LandingLineAlert from '$lib/components/landing/LandingLineAlert.svelte';
	import LandingAIBriefing from '$lib/components/landing/LandingAIBriefing.svelte';
	import LandingShowcase from '$lib/components/landing/LandingShowcase.svelte';
	import LandingCTA from '$lib/components/landing/LandingCTA.svelte';
	import LandingFooter from '$lib/components/landing/LandingFooter.svelte';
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
			<LandingStats />
			<LandingFeatures />
			<LandingLineAlert />
			<LandingAIBriefing />
			<LandingShowcase />
			<LandingCTA />
		</main>
		<LandingFooter />
	</div>
</div>
