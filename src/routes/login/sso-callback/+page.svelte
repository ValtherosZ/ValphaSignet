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
	 * buttons (the "returned to LINE" loop users saw). The component only
	 * renders as a fallback when someone lands here WITHOUT transfer params
	 * (e.g. stale bookmark) so they aren't stranded.
	 */
	import { SignIn } from 'svelte-clerk';
	import { page } from '$app/state';

	const isTransfer = $derived(page.url.searchParams.has('__clerk_db_jwt'));
</script>

<svelte:head>
	<title>Signing in — ValphaSignet</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background p-6">
	{#if isTransfer}
		<!-- Passive: ClerkJS completes the handshake, then follows
		     sign_in_force_redirect_url (=/dashboard) automatically. -->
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
