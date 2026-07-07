<script lang="ts">
	import { ClerkProvider } from 'svelte-clerk';
	import { QueryClientProvider } from '@tanstack/svelte-query';
	import { getQueryClient } from '$lib/queries/query-client';
	import AuthCacheGuard from '$lib/auth/AuthCacheGuard.svelte';
	import { initLang, readCookieLang } from '$lib/i18n/index.svelte';
	import '@fontsource-variable/geist';
	import '@fontsource-variable/geist-mono';
	import '@fontsource-variable/space-grotesk';
	import '@fontsource-variable/outfit';
	import './globals.css';

	const queryClient = getQueryClient();
	let { children, data } = $props<{ data: App.LayoutData }>();

	// Initialize i18n from SSR-detected language on first paint. The cookie
	// is the source of truth for anonymous users; signed-in users also get
	// their Clerk unsafeMetadata synced into the cookie by LanguageSwitcher.
	// Runs once on mount — subsequent navigations keep the reactive store.
	$effect(() => {
		const fromServer = data?.lang;
		const fromCookie = readCookieLang();
		initLang(fromCookie ?? fromServer ?? 'en');
	});
</script>

<ClerkProvider>
	<QueryClientProvider client={queryClient}>
		<AuthCacheGuard />
		{@render children?.()}
	</QueryClientProvider>
</ClerkProvider>
