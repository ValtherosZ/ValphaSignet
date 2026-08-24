<script lang="ts">
	/**
	 * Clerk component-auth callback page (required since sign_in_info moved to
	 * /login): Clerk lands the OAuth/SSO session-transfer continuation on
	 * {sign_in_url}/sso-callback with __clerk_db_jwt + redirect params.
	 *
	 * CRITICAL: when __clerk_db_jwt is present in the URL, we render ONLY a
	 * passive shell — no <SignIn/> form. ClerkJS auto-processes the transfer
	 * on page load; mounting the interactive component simultaneously re-runs
	 * sign-in initiation, racing the handshake and re-rendering the login
	 * buttons (the "returned to LINE" loop users saw).
	 *
	 * BUT the unmounted component was ALSO what performed the final hop to
	 * forceRedirectUrl after the transfer completed — leaving nobody to
	 * navigate (#116: stuck spinner → manual nav → perceived loop). So this
	 * page drives the hop itself: once the transferred session lands in the
	 * clerk context, go to /dashboard. A timeout renders an error card so a
	 * dead transfer never strands the user on the spinner.
	 */
	import { SignIn, useClerkContext } from 'svelte-clerk';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { Button } from '$lib/components/ui/button';

	const ctx = useClerkContext();

	const isTransfer = $derived(page.url.searchParams.has('__clerk_db_jwt'));
	let timedOut = $state(false);

	// Arm the stranded-transfer guard only while a transfer is pending.
	$effect(() => {
		if (!isTransfer || timedOut) return;
		if (ctx.isLoaded && ctx.session) return;
		const timer = setTimeout(() => (timedOut = true), 15_000);
		return () => clearTimeout(timer);
	});

	// Final hop: clerk-js processes __clerk_db_jwt on load; the moment the
	// session shows up in the context the transfer has succeeded. replaceState
	// drops the one-time transfer params from history (back button must not
	// re-enter this URL — replaying a consumed __clerk_db_jwt just errors).
	$effect(() => {
		if (!isTransfer || !ctx.isLoaded || !ctx.session) return;
		void goto('/dashboard', { replaceState: true });
	});
</script>

<svelte:head>
	<title>Signing in — ValphaSignet</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background p-6">
	{#if timedOut}
		<!-- Transfer never produced a session (expired/consumed __clerk_db_jwt,
		     network failure). Never strand the user on a spinner. -->
		<div class="max-w-md space-y-6 text-center">
			<h1 class="text-2xl font-semibold">Sign-in didn't complete</h1>
			<p class="text-sm text-muted-foreground">
				The authentication handoff expired or failed. Go back and try signing in again.
			</p>
			<Button onclick={() => (window.location.href = '/login')} class="w-full">
				Back to sign-in
			</Button>
		</div>
	{:else if isTransfer}
		<!-- Passive: ClerkJS completes the handshake; this page navigates to
		     /dashboard as soon as the session lands (see $effect above). -->
		<div class="flex flex-col items-center gap-3 text-muted-foreground">
			<div
				class="size-8 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-foreground"
				aria-hidden="true"
			></div>
			<p class="text-sm">Completing sign-in…</p>
		</div>
	{:else}
		<!-- No transfer params (direct visit/stale link): show the form. -->
		<SignIn fallbackRedirectUrl="/dashboard" forceRedirectUrl="/dashboard" signUpUrl="/signup" />
	{/if}
</div>
