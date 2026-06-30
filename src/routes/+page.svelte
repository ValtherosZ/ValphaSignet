<script lang="ts">
	import LandingBackground from '$lib/components/landing/LandingBackground.svelte';
	import LandingNav from '$lib/components/landing/LandingNav.svelte';
	import LandingHero from '$lib/components/landing/LandingHero.svelte';
	import LandingFeatures from '$lib/components/landing/LandingFeatures.svelte';
	import LandingShowcase from '$lib/components/landing/LandingShowcase.svelte';
	import LandingCTA from '$lib/components/landing/LandingCTA.svelte';
	import LandingFooter from '$lib/components/landing/LandingFooter.svelte';
</script>

<svelte:head>
	<title>ValphaSignet — Real-time Portfolio Tracking</title>
	<meta
		name="description"
		content="Track every position in real time. ValphaSignet unifies live quotes, P&L analytics, and trade markers into one powerful trading dashboard."
	/>
</svelte:head>

<div class="landing-theme">
	<LandingBackground />
	<div class="relative z-10">
		<LandingNav />
		<main>
			<LandingHero />
			<LandingFeatures />
			<LandingShowcase />
			<LandingCTA />
		</main>
		<LandingFooter />
	</div>
</div>
