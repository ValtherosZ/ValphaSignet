<script lang="ts">
	/**
	 * Clerk component-auth callback page for the SIGN-UP flow (required since
	 * /signup mounts <SignUp mode="redirect"> at its own path): Clerk lands the
	 * OAuth/SSO session-transfer continuation on {sign_up_path}/sso-callback
	 * with __clerk_db_jwt + redirect params. Without this page every OAuth
	 * registration died on SvelteKit's 404 (seen live: signup/sso-callback?
	 * sign_up_force_redirect_url=…dashboard → "Page not found").
	 *
	 * Mirrors /login/sso-callback and carries the same hard-won lessons:
	 *
	 * Transfer params MUST be consumed by a MOUNTED <SignUp/> — the processing
	 * lives in clerk-js's component flow, not its core bootstrap (#116: a
	 * passive shell rendered fine but NOTHING processed the params).
	 *
	 * NO `path`/`routing` props: svelte-clerk only accepts `path` with
	 * routing='path' (re-parses URL steps = the #115 re-initiation loop), and
	 * path+virtual THROWS at SSR render → 500 on every load. Default HASH
	 * routing is the supported, loop-safe config. The component consumes
	 * __clerk_db_jwt on hop 1; on continuation hops the session arrives via
	 * cookie and the ungated $effect below performs the /dashboard hop.
	 *
	 * sessionStorage key is SEPARATE from the sign-in callback's — the two
	 * flows must not share a retry flag (finishing a sign-in retry must not
	 * suppress a sign-up retry, and vice versa).
	 */
	import { SignUp, useClerkContext } from 'svelte-clerk';
	import { goto } from '$app/navigation';
	import { browser } from '$app/environment';
	import { Button } from '$lib/components/ui/button';

	const ctx = useClerkContext();

	let timedOut = $state(false);
	// One retry, then back to the form: reload can only rescue a transfer that
	// was blocked TEMPORARILY; a consumed/expired __clerk_db_jwt can never be
	// replayed (retry-loop bug — each reload re-landed on the timeout card).
	const RETRIED_FLAG = 'vs_signup_sso_retried';
	let retried = browser && sessionStorage.getItem(RETRIED_FLAG) === '1';

	// Stranded-transfer guard — armed on EVERY load: a browser extension can
	// kill clerk-js on any hop (ERR_BLOCKED_BY_CLIENT → M_ID TypeError),
	// leaving the page silent forever. Any load that neither gets a session
	// nor completes within 15s shows the recovery card. The timer disarms the
	// moment a session lands (success path never sees the card).
	$effect(() => {
		if (timedOut) return;
		if (ctx.isLoaded && ctx.session) return;
		const timer = setTimeout(() => (timedOut = true), 15_000);
		return () => clearTimeout(timer);
	});

	// Final hop: the moment ANY load of this page sees a live session in the
	// context, the sign-up chain has succeeded → continue to the app.
	// replaceState drops one-time transfer params from history (back button
	// must not re-enter this URL — replaying a consumed JWT just errors).
	$effect(() => {
		if (!ctx.isLoaded || !ctx.session) return;
		void goto('/dashboard', { replaceState: true });
	});
</script>

<svelte:head>
	<title>Signing up — ValphaSignet</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background p-6">
	{#if timedOut}
		<!-- Transfer never produced a session (expired/consumed __clerk_db_jwt,
		     blocked clerk-js, network failure). Never strand the user on a
		     spinner. Retry RELOADS (not href='/signup'): if the blocker was
		     paused meanwhile, the reload resumes the in-flight transfer
		     instead of discarding it back to the form. -->
		<div class="max-w-md space-y-6 text-center">
			<h1 class="text-2xl font-semibold">Sign-up didn't complete</h1>
			<p class="text-sm text-muted-foreground">
				The authentication handoff expired or was blocked. If you use an ad-blocker or
				privacy extension, pause it for this site first, then try again.
			</p>
			{#if retried}
				<!-- Reload already happened once and the transfer still didn't land —
				     the JWT is consumed/expired; replaying it forever is the loop. -->
				<Button onclick={() => (window.location.href = '/login')} class="w-full">
					Back to sign-in
				</Button>
				<a
					href="/signup"
					class="text-muted-foreground hover:text-foreground block text-xs underline underline-offset-4"
				>
					Back to sign-up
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
		<SignUp fallbackRedirectUrl="/dashboard" forceRedirectUrl="/dashboard" signInUrl="/login" />
	{/if}
</div>
