<script lang="ts">
	import { SignIn } from 'svelte-clerk';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { Button } from '$lib/components/ui/button';

	const auth = useAuth();

	// No client-side isSignedIn→goto here: with mode="redirect" +
	// forceRedirectUrl="/dashboard", Clerk owns post-auth navigation. An eager
	// goto can fire MID-handshake (clerk-js briefly reports a previous
	// session), unmount <SignIn>, and orphan the OAuth attempt — the
	// double-attempt pattern behind the LINE invalid_grant loop.

	// Detect ClerkJS load failure (DNS issue)
	let clerkFailed = $state(false);
	$effect(() => {
		if (auth.isLoaded) return;
		const timer = setTimeout(() => {
			if (!auth.isLoaded) clerkFailed = true;
		}, 15000);
		return () => clearTimeout(timer);
	});

	function reload() {
		window.location.reload();
	}
</script>

<svelte:head>
	<title>Sign in — ValphaSignet</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background p-6">
	{#if clerkFailed}
		<div class="max-w-md space-y-6 text-center">
			<h1 class="text-2xl font-semibold">Unable to load sign-in</h1>
			<p class="text-sm text-muted-foreground">
				The authentication service couldn't be reached. This is usually a DNS issue.
				Try changing your DNS to <strong>1.1.1.1</strong> (Cloudflare) or <strong>8.8.8.8</strong> (Google),
				then reload.
			</p>
			<Button onclick={reload} class="w-full">
				Retry
			</Button>
			<p class="text-xs text-muted-foreground">
				On Windows: Settings → Network → DNS → 1.1.1.1, then run <code>ipconfig /flushdns</code>
			</p>
		</div>
	{:else}
		<SignIn mode="redirect" fallbackRedirectUrl="/dashboard" forceRedirectUrl="/dashboard" signUpUrl="/signup" />
	{/if}
</div>
