<script lang="ts">
	import { onMount } from 'svelte';
	import Background from '$lib/components/marketing/Background.svelte';
	import Nav from '$lib/components/marketing/Nav.svelte';
	import Hero from '$lib/components/marketing/Hero.svelte';
	import Spine from '$lib/components/marketing/Spine.svelte';
	import PromoVideos from '$lib/components/marketing/PromoVideos.svelte';
	import Pricing from '$lib/components/marketing/Pricing.svelte';
	import CloseCta from '$lib/components/marketing/CloseCta.svelte';
	import Footer from '$lib/components/marketing/Footer.svelte';
	import {
		landingTheme,
		initLandingTheme,
		themeColorFor,
		type LandingTheme
	} from '$lib/theme.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { initLang, resolveDefaultLang } from '$lib/i18n';
	import { goto } from '$app/navigation';

	let { data }: { data: { theme: LandingTheme } } = $props();

	// Signed-in fallback: the server load already redirects authed users to
	// /dashboard, but after Clerk's OAuth redirect-mode callback the session
	// cookie may not be visible to SSR on the very first render — the landing
	// renders instead. clerk-js knows the session a moment later, so bounce
	// here. (Clerk context comes from the root layout's ClerkProvider.)
	const auth = useAuth();
	$effect(() => {
		if (auth.isSignedIn) {
			goto('/dashboard', { replaceState: true });
		}
	});

	// SSR + first client render use the cookie-resolved data.theme (no
	// hydration mismatch, no cross-request store leakage). After mount the
	// store takes over so the toggle can flip the class reactively.
	let mounted = $state(false);
	onMount(() => {
		initLandingTheme(data.theme);
		initLang(resolveDefaultLang()); // cookie -> Thai browser -> English
		mounted = true;
	});
	const theme = $derived(mounted ? $landingTheme : data.theme);
</script>

<svelte:head>
	<title>ValphaSignet — Proactive portfolio intelligence</title>
	<link rel="canonical" href="https://www.valphasignet.xyz/" />
	<meta
		name="description"
		content="Track every stock, ETF and coin you own with real-time quotes, AI market explanations, and instant LINE + email alerts. Read-only portfolio tracking — no brokerage login."
	/>
	<meta name="theme-color" content={themeColorFor(theme)} />

	<!-- Social cards -->
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="ValphaSignet" />
	<meta property="og:title" content="ValphaSignet — Proactive portfolio intelligence" />
	<meta
		property="og:description"
		content="You can't watch the market all day. Something should. Real-time quotes, AI explanations, and instant LINE + email alerts for your portfolio."
	/>
	<meta property="og:url" content="https://www.valphasignet.xyz/" />
	<meta property="og:image" content="https://www.valphasignet.xyz/og-landing.png" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content="ValphaSignet — Proactive portfolio intelligence" />
	<meta
		name="twitter:description"
		content="Real-time quotes, AI market explanations, and instant LINE + email alerts. Read-only portfolio tracking."
	/>
	<meta name="twitter:image" content="https://www.valphasignet.xyz/og-landing.png" />

	<!-- Structured data: rich-result eligibility (Organization + app) -->
	<script type="application/ld+json">
		{
			"@context": "https://schema.org",
			"@graph": [
				{
					"@type": "Organization",
					"name": "ValphaSignet",
					"url": "https://www.valphasignet.xyz/",
					"logo": "https://www.valphasignet.xyz/logo-square.png"
				},
				{
					"@type": "WebApplication",
					"name": "ValphaSignet",
					"url": "https://www.valphasignet.xyz/",
					"applicationCategory": "FinanceApplication",
					"operatingSystem": "Web",
					"description": "Proactive portfolio intelligence — real-time quotes, AI market explanations, and instant LINE + email alerts. Read-only portfolio tracking.",
					"offers": { "@type": "Offer", "price": "0", "priceCurrency": "USD" }
				}
			]
		}
	</script>
</svelte:head>

<div class="landing-theme theme-{theme} antialiased">
	<Background />
	<div class="relative z-10">
		<Nav />
		<main id="main-content">
			<Hero />
			<Spine />
			<PromoVideos />
			<Pricing />
			<CloseCta />
		</main>
		<Footer />
	</div>
</div>
