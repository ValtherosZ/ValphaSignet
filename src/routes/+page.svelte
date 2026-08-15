<script lang="ts">
	import Background from '$lib/components/marketing/Background.svelte';
	import Nav from '$lib/components/marketing/Nav.svelte';
	import Hero from '$lib/components/marketing/Hero.svelte';
	import Spine from '$lib/components/marketing/Spine.svelte';
	import Pricing from '$lib/components/marketing/Pricing.svelte';
	import CloseCta from '$lib/components/marketing/CloseCta.svelte';
	import Footer from '$lib/components/marketing/Footer.svelte';
	import Marquee from '$lib/components/magic/Marquee.svelte';
	import { tickerItems } from '$lib/data/mock-market';
</script>

<svelte:head>
	<title>ValphaSignet — Proactive portfolio intelligence</title>
	<meta
		name="description"
		content="Track every stock, ETF and coin you own with real-time quotes, AI market explanations, and instant LINE + email alerts. Read-only portfolio tracking — no brokerage login."
	/>
	<meta name="theme-color" content="#0d0d0d" />
</svelte:head>

<div class="landing-theme theme-dark antialiased">
	<Background />
	<div class="relative z-10">
		<Nav />
		<main id="main-content">
			<Hero />
			<div class="relative z-10 border-y border-hairline bg-surface/40 py-3">
				<Marquee items={tickerItems} />
			</div>
			<Spine />
			<Pricing />
			<CloseCta />
		</main>
		<Footer />
	</div>
</div>
