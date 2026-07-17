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
</script>

<ClerkProvider
	proxyUrl="/clerk-api"
	signInUrl="/login"
	signUpUrl="/signup"
	signInForceRedirectUrl="/dashboard"
	signUpForceRedirectUrl="/dashboard"
	signInFallbackRedirectUrl="/dashboard"
	signUpFallbackRedirectUrl="/dashboard"
>
	<QueryClientProvider client={queryClient}>
		<AuthCacheGuard />
		{@render children?.()}
		<Toaster position="top-right" richColors expand={false} duration={6000} />
	</QueryClientProvider>
</ClerkProvider>
