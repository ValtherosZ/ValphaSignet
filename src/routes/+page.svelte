<script lang="ts">
	import LandingBackground from '$lib/components/landing/LandingBackground.svelte';
	import LandingNav from '$lib/components/landing/LandingNav.svelte';
	import LandingHero from '$lib/components/landing/LandingHero.svelte';
	import LandingFeatures from '$lib/components/landing/LandingFeatures.svelte';
	import LandingShowcase from '$lib/components/landing/LandingShowcase.svelte';
	import LandingNotificationShowcase from '$lib/components/landing/LandingNotificationShowcase.svelte';
	import LandingLineAlert from '$lib/components/landing/LandingLineAlert.svelte';
	import LandingAIBriefing from '$lib/components/landing/LandingAIBriefing.svelte';
	import LandingCTA from '$lib/components/landing/LandingCTA.svelte';
	import LandingFooter from '$lib/components/landing/LandingFooter.svelte';
	import Marquee from '$lib/components/magic/Marquee.svelte';

	const tickerItems = [
		{ symbol: 'NVDA', change: -2.21 },
		{ symbol: 'AAPL', change: 1.24 },
		{ symbol: 'TSLA', change: -0.92 },
		{ symbol: 'KTOS', change: 4.28 },
		{ symbol: 'AVGO', change: -1.96 },
		{ symbol: 'BA', change: -0.43 },
		{ symbol: 'GOOGL', change: -0.70 },
		{ symbol: 'AMZN', change: -0.92 },
		{ symbol: 'BTC', change: -1.79 },
		{ symbol: 'META', change: 0.34 },
	];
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
			<LandingFeatures />
			<LandingShowcase />
			<LandingNotificationShowcase />
			<LandingLineAlert />
			<LandingAIBriefing />
			<LandingCTA />
		</main>
		<LandingFooter />
	</div>
</div>
