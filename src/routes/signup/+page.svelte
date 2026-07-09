<script lang="ts">
	import { SignUp } from 'svelte-clerk';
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
	<title>Sign up — ValphaSignet</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background p-6">
	<SignUp fallbackRedirectUrl="/dashboard" forceRedirectUrl="/dashboard" signInUrl="/login" />
</div>
