<script lang="ts">
	import { SignUp, ClerkLoaded, ClerkLoading } from 'svelte-clerk';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { Button } from '$lib/components/ui/button';
	import AuthCardSkeleton from '$lib/components/AuthCardSkeleton.svelte';

	const auth = useAuth();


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
	<link rel="prefetch" href="https://clerk.valphasignet.xyz/npm/@clerk/clerk-js@6/dist/clerk.browser.js" />
	<link rel="canonical" href="https://www.valphasignet.xyz/signup" />
	<title>Sign up — ValphaSignet</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background p-6">
	{#if clerkFailed}
		<div class="max-w-md space-y-6 text-center">
			<h1 class="text-2xl font-semibold">Unable to load sign-up</h1>
			<p class="text-sm text-muted-foreground">
				The authentication service couldn't be reached. Try changing your DNS to
				<strong>1.1.1.1</strong> or <strong>8.8.8.8</strong>, then reload.
			</p>
			<Button onclick={reload} class="w-full">Retry</Button>
		</div>
	{:else}
		<div class="w-full max-w-md space-y-4">
			<ClerkLoading>
				<AuthCardSkeleton heading="h-7 w-48" sub="h-3 w-60" rows={2} />
			</ClerkLoading>
			<ClerkLoaded>
				<SignUp mode="redirect" fallbackRedirectUrl="/dashboard" forceRedirectUrl="/dashboard" signInUrl="/login" />
			</ClerkLoaded>
			<p class="text-center text-sm text-muted-foreground">
				Already have an account?
				<a href="/login" class="font-medium text-primary hover:underline">Sign in</a>
			</p>
		</div>
	{/if}
</div>
