<script lang="ts">
	import { ClerkProvider } from 'svelte-clerk';
	import { QueryClientProvider } from '@tanstack/svelte-query';
	import { getQueryClient } from '$lib/queries/query-client';
	import AuthCacheGuard from '$lib/auth/AuthCacheGuard.svelte';
	import { Toaster } from 'svelte-sonner';
	import { browser } from '$app/environment';
	import '@fontsource-variable/geist';
	import '@fontsource-variable/geist-mono';
	import './globals.css';

	const queryClient = getQueryClient();
	let { children } = $props();

	// Remove the pre-paint boot splash (app.html) — the app is live now. Runs
	// once per hydration; a no-op afterwards (element already gone). The 7s
	// inline timeout in app.html covers the never-hydrates case.
	$effect(() => {
		document.getElementById('vs-boot-splash')?.remove();
	});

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

<ClerkProvider proxyUrl={clerkProxyUrl} telemetry={false}>
	<QueryClientProvider client={queryClient}>
		<AuthCacheGuard />
		<div data-sveltekit-preload-data="hover">
			{@render children?.()}
		</div>
		<Toaster position="top-right" richColors expand={false} duration={6000} />
	</QueryClientProvider>
</ClerkProvider>
