<script lang="ts">
	import { ClerkProvider } from 'svelte-clerk';
	import { QueryClientProvider } from '@tanstack/svelte-query';
	import { getQueryClient } from '$lib/queries/query-client';
	import AuthCacheGuard from '$lib/auth/AuthCacheGuard.svelte';
	import { Toaster } from 'svelte-sonner';
	import '@fontsource-variable/geist';
	import '@fontsource-variable/geist-mono';
	import '@fontsource-variable/space-grotesk';
	import '@fontsource-variable/outfit';
	import './globals.css';

 const queryClient = getQueryClient();
	let { children } = $props();

	// Same-origin Clerk proxy via Vercel rewrite — avoids cross-origin
	// cookie issues. Vercel proxies /clerk-api/* to clerk.valphasignet.xyz
	// server-side (Vercel can resolve the DNS; user's browser can't).
	const clerkProxy = '/clerk-api';
</script>

<ClerkProvider proxyUrl={clerkProxy}>
	<QueryClientProvider client={queryClient}>
		<AuthCacheGuard />
		{@render children?.()}
		<Toaster position="top-right" richColors expand={false} duration={6000} />
	</QueryClientProvider>
</ClerkProvider>
