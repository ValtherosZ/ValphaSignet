<script lang="ts">
	import { SignUp } from 'svelte-clerk';
</script>

<svelte:head>
	<title>Sign up — ValphaSignet</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background p-6">
	<SignUp fallbackRedirectUrl="/dashboard" forceRedirectUrl="/dashboard" signInUrl="/login" />
</div>
