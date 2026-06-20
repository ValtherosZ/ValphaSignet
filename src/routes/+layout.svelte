<script lang="ts">
	import { ClerkProvider } from 'svelte-clerk';
	import { QueryClientProvider } from '@tanstack/svelte-query';
	import { getQueryClient } from '$lib/queries/query-client';
	import '@fontsource-variable/geist';
	import '@fontsource-variable/geist-mono';
	import './globals.css';

	const queryClient = getQueryClient();
	let { children } = $props();
</script>

<ClerkProvider>
	<QueryClientProvider client={queryClient}>
		{@render children?.()}
	</QueryClientProvider>
</ClerkProvider>
