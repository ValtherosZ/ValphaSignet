<script lang="ts">
	/**
	 * Clerk component-auth callback page (required since sign_in_url moved to
	 * /login): Clerk lands the OAuth/SSO session-transfer continuation on
	 * {sign_in_url}/sso-callback with __clerk_db_jwt + redirect params. The
	 * <SignIn/> component mounted here auto-detects the callback, completes
	 * the session handshake, then follows forceRedirectUrl (=/dashboard).
	 * Without this route the handshake 404'd and LINE/Google sign-in loops
	 * ended in invalid_grant.
	 */
	import { SignIn } from 'svelte-clerk';
</script>

<svelte:head>
	<title>Signing in — ValphaSignet</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background p-6">
	<SignIn mode="redirect" fallbackRedirectUrl="/dashboard" forceRedirectUrl="/dashboard" signUpUrl="/signup" />
</div>
