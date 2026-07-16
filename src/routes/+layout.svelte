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

	// Use Worker proxy for ALL Clerk requests so browsers that can't resolve
	// clerk.valphasignet.xyz (Thai ISP DNS) can still authenticate.
	// proxyUrl is Clerk's official proxy feature — routes scripts, UI, and API.
	const clerkProxy = 'https://valphasignet-gateway.napath8899.workers.dev/clerk-api';
</script>

<ClerkProvider proxyUrl={clerkProxy}>
	<QueryClientProvider client={queryClient}>
		<AuthCacheGuard />
		{@render children?.()}
		<Toaster position="top-right" richColors expand={false} duration={6000} />
	</QueryClientProvider>
</ClerkProvider>
