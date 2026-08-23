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
	<!-- Default (non-redirect) mode: this page PROCESSES the __clerk_db_jwt
	     handshake param via the component; mode="redirect" here re-initiated an
	     OAuth flow and caused Clerk to append /sso-callback again (doubled path). -->
	<SignIn fallbackRedirectUrl="/dashboard" forceRedirectUrl="/dashboard" signUpUrl="/signup" />
</div>
