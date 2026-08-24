<script lang="ts">
	/**
	 * Clerk component-auth callback page (required since sign_in_info moved to
	 * /login): Clerk lands the OAuth/SSO session-transfer continuation on
	 * {sign_in_url}/sso-callback with __clerk_db_jwt + redirect params.
	 *
	 * Transfer params MUST be consumed by a MOUNTED <SignIn/> — the processing
	 * lives in clerk-js's component flow, not its core bootstrap. Proven live
	 * (#116): the #115 passive shell rendered fine but NOTHING processed the
	 * params — zero navigation followed, user stranded on the spinner.
	 *
	 * The earlier "returned to LINE" loop was NOT caused by mounting per se:
	 * a bare <SignIn/> mis-read the callback path as a fresh sign-in start
	 * (URL-step routing) and re-initiated. The canonical fix is explicit
	 * `path` + `routing="virtual"` — with virtual routing there are no URL
	 * steps to parse, so the component goes straight into transfer mode.
	 * A $effect drives goto(/dashboard) as belt-and-braces once the session
	 * lands, and a timeout catches dead transfers (expired/consumed JWT).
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
		<!-- Consumes the transfer: explicit path + virtual routing = no URL-step
		     parsing, so this cannot re-initiate sign-in (the old LINE loop).
		     After consuming __clerk_db_jwt clerk-js navigates per the
		     sign_in_force_redirect_url param (=/dashboard). -->
		<SignIn
			path="/login/sso-callback"
			routing="virtual"
			fallbackRedirectUrl="/dashboard"
			forceRedirectUrl="/dashboard"
			signUpUrl="/signup"
		/>
	{:else}
		<!-- No transfer params (direct visit/stale link): show the form. -->
		<SignIn fallbackRedirectUrl="/dashboard" forceRedirectUrl="/dashboard" signUpUrl="/signup" />
	{/if}
</div>
