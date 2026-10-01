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
	 * `path` + `routing="virtual"` on EVERY load of this page (#116 followup:
	 * gating on __clerk_db_jwt broke the SECOND hop — after clerk-js consumes
	 * the JWT it continues via /sso-callback/sso-callback → 307 back WITHOUT
	 * __clerk_db_jwt in the URL; a plain <SignIn/> then polled sign_ins
	 * forever and never finalized). A $effect drives goto(/dashboard) once
	 * the session lands, and a timeout catches dead transfers.
	 */
	import { SignIn, useClerkContext } from 'svelte-clerk';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { goto } from '$app/navigation';
	import { browser } from '$app/environment';
	import { Button } from '$lib/components/ui/button';

	const ctx = useClerkContext();
	const auth = useAuth();

	let timedOut = $state(false);
	// One retry, then start over: reload can only rescue a transfer that was
	// blocked TEMPORARILY; a consumed/expired __clerk_db_jwt can never be
	// replayed (Retry-loop bug — each reload re-landed on the timeout card).
	const RETRIED_FLAG = 'vs_sso_retried';
	let retried = browser && sessionStorage.getItem(RETRIED_FLAG) === '1';

	// Stranded-transfer guard — armed on EVERY load (not just the first hop
	// with __clerk_db_jwt): a browser extension can kill clerk-js on any hop
	// (ERR_BLOCKED_BY_CLIENT → M_ID TypeError), leaving the page silent
	// forever with no error surfaced. Any load that neither gets a session
	// nor completes within 15s shows the recovery card. The timer disarms
	// the moment a session lands (success path never sees the card).
	$effect(() => {
		if (timedOut) return;
		if (ctx.isLoaded && ctx.session) return;
		const timer = setTimeout(() => (timedOut = true), 15_000);
		return () => clearTimeout(timer);
	});

	// Final hop: the moment ANY load of this page sees a live session in the
	// context, the sign-in chain has succeeded → continue to the app.
	// Before navigating, PROVE the session can actually mint a token
	// (bounded 3s): navigating the instant ctx.session appears raced the
	// (app) SSR guard — the fresh __session cookie wasn't always usable
	// server-side yet → 307 back to /login → bounce loop on first login.
	// getToken() also pre-warms the Worker app-token the dashboard's first
	// live fetch needs. On timeout/failure we STILL navigate — the /login
	// bounce guard (1.5s stable-session check) remains the backstop, so
	// this can only make the happy path smoother, never strand the user.
	// replaceState drops one-time transfer params from history (back button
	// must not re-enter this URL — replaying a consumed JWT just errors).
	let navigatingAway = false;
	$effect(() => {
		if (!ctx.isLoaded || !ctx.session || navigatingAway) return;
		navigatingAway = true;
		void (async () => {
			try {
				await Promise.race([
					auth.getToken(),
					new Promise<null>((resolve) => setTimeout(() => resolve(null), 3_000))
				]);
			} catch {
				/* getToken never rejects by contract — belt and braces */
			}
			await goto('/dashboard', { replaceState: true });
		})();
	});
</script>

<svelte:head>
	<title>Signing in — ValphaSignet</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background p-6">
	{#if timedOut}
		<!-- Transfer never produced a session (expired/consumed __clerk_db_jwt,
		     blocked clerk-js, network failure). Never strand the user on a
		     spinner. Retry RELOADS (not href='/login'): if the blocker was
		     paused meanwhile, the reload resumes the in-flight transfer
		     instead of discarding it back to the form. -->
		<div class="max-w-md space-y-6 text-center">
			<h1 class="text-2xl font-semibold">Sign-in didn't complete</h1>
			<p class="text-sm text-muted-foreground">
				The authentication handoff expired or was blocked. If you use an ad-blocker or
				privacy extension, pause it for this site first. First time here? Create your
				account, then sign in.
			</p>
			{#if retried}
				<!-- Reload already happened once and the transfer still didn't land —
				     the JWT is consumed/expired; replaying it forever is the loop. -->
				<Button onclick={() => (window.location.href = '/signup')} class="w-full">
					Create your account
				</Button>
				<a
					href="/login"
					class="text-muted-foreground hover:text-foreground block text-xs underline underline-offset-4"
				>
					Back to sign-in
				</a>
			{:else}
				<Button
					onclick={() => {
						if (browser) sessionStorage.setItem(RETRIED_FLAG, '1');
						window.location.reload();
					}}
					class="w-full"
				>
					Retry
				</Button>
			{/if}
		</div>
	{:else}
		<!-- NO `path`/`routing` props: svelte-clerk only accepts `path` with
		     routing='path' (path routing re-parses URL steps = the #115
		     re-initiation loop), and path+virtual THROWS at SSR render → 500
		     (#116 live: every load of this page died server-side). Default
		     HASH routing is the supported, loop-safe config: steps live in
		     #hash, never the pathname. The component consumes __clerk_db_jwt
		     on hop 1; on continuation hops the session arrives via cookie and
		     the ungated $effect above performs the /dashboard hop. -->
		<SignIn fallbackRedirectUrl="/dashboard" forceRedirectUrl="/dashboard" signUpUrl="/signup" />
	{/if}
</div>
