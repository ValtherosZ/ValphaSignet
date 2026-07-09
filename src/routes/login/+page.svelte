<script lang="ts">
	import { SignIn } from 'svelte-clerk';
	import { goto } from '$app/navigation';
	import { useAuth } from '$lib/auth/clerk.svelte';

	const auth = useAuth();

	$effect(() => {
		if (auth.isSignedIn) {
			goto('/dashboard', { replaceState: true });
		}
	});
</script>

<svelte:head>
	<title>Sign in — ValphaSignet</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background p-6">
	<SignIn fallbackRedirectUrl="/dashboard" forceRedirectUrl="/dashboard" signUpUrl="/signup" />
</div>
