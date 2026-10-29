<script lang="ts">
	import { ClerkProvider } from 'svelte-clerk';
	import { QueryClientProvider } from '@tanstack/svelte-query';
	import { getQueryClient } from '$lib/queries/query-client';
	import AuthCacheGuard from '$lib/auth/AuthCacheGuard.svelte';
	import AuthRecovery from '$lib/auth/AuthRecovery.svelte';
	import { Toaster } from 'svelte-sonner';
	import { browser } from '$app/environment';
	import { page } from '$app/state';
	import { landingTheme } from '$lib/theme.svelte';
	import { endInitialPass } from '$lib/actions/motion-reveal';
	import { env } from '$env/dynamic/public';
	import '@fontsource-variable/geist';
	import '@fontsource-variable/geist-mono';
	// Capacitor runtime (window.Capacitor) MUST exist before any component
	// checks isCapacitorNative() — in the remote-URL Android shell the runtime
	// is not auto-injected, so eager-load it everywhere. Browsers get a no-op
	// web instance; the native WebView gets the bridge and native plugins.
	import '@capacitor/core';
	import './globals.css';

	const queryClient = getQueryClient();
	let { children } = $props();

	// Google Search Console ownership proof. The token is PUBLIC by design
	// (it ships in the HTML head); the env var allows rotating it from the
	// Vercel dashboard without a code change.
	const gscVerification = env.PUBLIC_GSC_VERIFICATION || 'luZkZwra_a90WEZyUOL7DPAybt0oxUP28upfcaDNxQc';

	// Remove the pre-paint boot splash (app.html) — the app is live now.
	// Backstop only: the inline script removes it at DOMContentLoaded (the
	// splash's job ends when the SSR document parses, hydration or not).
	$effect(() => {
		document.getElementById('vs-boot-splash')?.remove();
		// Child effects (motionReveal) have already run; end the first-load pass
		// after the next frame so on-screen blocks were not hidden (no flicker).
		requestAnimationFrame(() => endInitialPass());
	});

	// Toaster theme per surface: only the landing has a dark mode (cookie-
	// driven .theme-dark); the app + auth pages are fixed light surfaces.
	// SSR default 'light' matches everywhere except a dark landing.
	const toastTheme = $derived(page.url.pathname === '/' ? $landingTheme : 'light');

	// Preview deployments set PUBLIC_CLERK_PROXY_URL="/clerk-api" (relative —
	// the deployment host changes per build). The server-side Clerk handler
	// resolves it against the request URL, but clerk-js needs an absolute
	// origin to compute its script/FAPI URLs, so expand it client-side.
	const clerkProxyUrl = $derived(
		browser && import.meta.env.PUBLIC_CLERK_PROXY_URL?.startsWith('/')
			? `${location.origin}${import.meta.env.PUBLIC_CLERK_PROXY_URL}`
			: import.meta.env.PUBLIC_CLERK_PROXY_URL
	);
</script>

<svelte:head>
	<meta name="google-site-verification" content={gscVerification} />
</svelte:head>

<ClerkProvider proxyUrl={clerkProxyUrl} telemetry={false}>
	<QueryClientProvider client={queryClient}>
			<AuthCacheGuard />
			<AuthRecovery />
		<div data-sveltekit-preload-data="hover">
			{@render children?.()}
		</div>
		<Toaster position="top-right" theme={toastTheme} richColors expand={false} duration={6000} />
	</QueryClientProvider>
</ClerkProvider>
