<script lang="ts">
	import { ClerkProvider } from 'svelte-clerk';
	import { QueryClientProvider } from '@tanstack/svelte-query';
	import { getQueryClient } from '$lib/queries/query-client';
	import AuthCacheGuard from '$lib/auth/AuthCacheGuard.svelte';
	import '@fontsource-variable/geist';
	import '@fontsource-variable/geist-mono';
	import '@fontsource-variable/space-grotesk';
	import '@fontsource-variable/outfit';
	import './globals.css';

	const queryClient = getQueryClient();
	let { children } = $props();
</script>

<ClerkProvider>
	<QueryClientProvider client={queryClient}>
		<AuthCacheGuard />
		{@render children?.()}
	</QueryClientProvider>
</ClerkProvider>
