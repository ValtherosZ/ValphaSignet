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

	// Use Worker proxy for Clerk Frontend API so browsers that can't resolve
	// clerk.valphasignet.xyz (e.g. Thai ISP DNS) can still authenticate.
	// frontendApi: controls where API calls go (v1/client, v1/environment)
	// __internal_clerkJSUrl: controls where the ClerkJS script loads from
	const clerkProxy = 'https://valphasignet-gateway.napath8899.workers.dev/clerk-api';
</script>

<ClerkProvider
	frontendApi={clerkProxy}
	__internal_clerkJSUrl={`${clerkProxy}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`}
>
	<QueryClientProvider client={queryClient}>
		<AuthCacheGuard />
		{@render children?.()}
		<Toaster position="top-right" richColors expand={false} duration={6000} />
	</QueryClientProvider>
</ClerkProvider>
