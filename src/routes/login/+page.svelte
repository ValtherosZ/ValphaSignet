<script lang="ts">
	import { SignIn } from 'svelte-clerk';
</script>

<svelte:head>
	<title>Sign in — ValphaSignet</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background p-6">
	<SignIn fallbackRedirectUrl="/dashboard" forceRedirectUrl="/dashboard" signUpUrl="/signup" />
</div>
