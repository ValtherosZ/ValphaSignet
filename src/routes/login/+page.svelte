<script lang="ts">
	import { SignIn, ClerkLoaded, ClerkLoading } from 'svelte-clerk';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { Button } from '$lib/components/ui/button';
	import AuthCardSkeleton from '$lib/components/AuthCardSkeleton.svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { reportDiagnostic } from '$lib/diagnostics';
	import { resetAuth401Bounces } from '$lib/auth/auth-bounce';
	import { t } from '$lib/i18n';

	const auth = useAuth();

	// No EAGER isSignedIn→goto here: with mode="redirect" +
	// forceRedirectUrl="/dashboard", Clerk owns post-auth navigation. An eager
	// goto can fire MID-handshake (clerk-js briefly reports a previous
	// session), unmount <SignIn>, and orphan the OAuth attempt — the
	// double-attempt pattern behind the LINE invalid_grant loop.
	//
	// BUT (#117): when Clerk's own post-auth redirect is eaten (extension
	// blocked clerk-js navigation, stale chunk after deploy), a signed-in
	// user sat on this form forever. Safety net: a session that reports
	// STABLE for 1.5s continuous — long after the mid-handshake flicker
	// window closes — is a completed sign-in → continue to the app. The
	// 1.5s window is what makes this safe where the eager goto was not:
	// a transient handshake flicker flips isSignedIn false again and
	// resets the clock before it ever fires.
	//
	// BOUNCE BREAKER: after OAuth, the fresh __session cookie may not be
	// SSR-visible yet (the race the landing page documents) — the (app)
	// server layout 307s back to /login and this guard re-fires, ping-ponging
	// until a manual reload. From the SECOND bounce in a tab we hard-navigate
	// (location.href = full SSR with settled cookies), breaking the race.
	const BOUNCE_KEY = 'vs_auth_bounces';
	const bounceCount = (): number => {
		try {
			return Number(sessionStorage.getItem(BOUNCE_KEY) ?? '0');
		} catch {
			return 0;
		}
	};
	const setBounceCount = (n: number): void => {
		try {
			sessionStorage.setItem(BOUNCE_KEY, String(n));
		} catch {
			/* storage blocked — soft path only */
		}
	};
	// Why we landed here (AuthRecovery 401 path): show a short notice above
	// the card instead of a silent bounce. `loop` also disables the
	// auto-return guard below (see LOOP BREAKER).
	const reason = $derived(page.url.searchParams.get('reason'));

	// A genuinely signed-out visit to /login resets the counter so the NEXT
	// sign-in starts on the fast soft path. Also clears the app-side 401
	// recovery counter (AuthRecovery) — the terminal path signs the user
	// out before landing here, so a fresh sign-in starts clean.
	$effect(() => {
		if (auth.isLoaded && !auth.isSignedIn) {
			setBounceCount(0);
			resetAuth401Bounces();
		}
	});
	$effect(() => {
		if (!auth.isLoaded) return;
		// LOOP BREAKER: after a terminal auth-bounce trip (AuthRecovery signed
		// the zombie session out and sent us here with ?reason=loop), the
		// stable-isSignedIn auto-return MUST stay off — a half-dead session
		// still reports signed-in, and auto-returning re-enters the 401 loop
		// (the /login ↔ /dashboard ping-pong). Only an EXPLICIT fresh sign-in
		// returns to the app (the <SignIn> card's own forceRedirectUrl).
		if (reason === 'loop') return;
		let since: number | null = null;
		const iv = setInterval(() => {
			if (auth.isSignedIn) {
				if (since === null) since = Date.now();
				else if (Date.now() - since >= 1500) {
					clearInterval(iv);
					const bounces = bounceCount() + 1;
					setBounceCount(bounces);
					// Evidence net: counts the server-race occurrences.
					reportDiagnostic('auth-bounce-race', `signed-in user landed on /login (bounce ${bounces})`);
					if (bounces >= 2) {
						window.location.href = '/dashboard';
						return;
					}
					void goto('/dashboard', { replaceState: true });
				}
			} else {
				since = null;
			}
		}, 500);
		return () => clearInterval(iv);
	});

	// Detect ClerkJS load failure (DNS issue / extension block)
	let clerkFailed = $state(false);
	$effect(() => {
		if (auth.isLoaded) return;
		const timer = setTimeout(() => {
			if (!auth.isLoaded) {
				clerkFailed = true;
				// Self-report — intermittent extension/DNS blocks were invisible
				// server-side (the card only helped users who saw it).
				reportDiagnostic('clerk-load-failed', 'clerk-js did not boot within 15s on /login');
			}
		}, 15000);
		return () => clearTimeout(timer);
	});

	function reload() {
		window.location.reload();
	}
</script>

<svelte:head>
	<link rel="prefetch" href="https://clerk.valphasignet.xyz/npm/@clerk/clerk-js@6/dist/clerk.browser.js" />
	<link rel="canonical" href="https://www.valphasignet.xyz/login" />
	<title>Sign in — ValphaSignet</title>
	<!-- clerk/ui JS is only needed here (renders <SignIn>) — moved from the
		global app.html prefetch so non-login visitors never download it. -->
	<link
		rel="prefetch"
		href="https://clerk.valphasignet.xyz/npm/@clerk/ui@1.33.0/dist/ui.browser.js"
		as="script"
		crossorigin="anonymous"
	/>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background p-6">
	{#if clerkFailed}
		<div class="max-w-md space-y-6 text-center">
			<h1 class="text-2xl font-semibold">Unable to load sign-in</h1>
			<p class="text-sm text-muted-foreground">
				The authentication service couldn't be reached. This is usually a DNS issue.
				Try changing your DNS to <strong>1.1.1.1</strong> (Cloudflare) or <strong>8.8.8.8</strong> (Google),
				then reload.
			</p>
			<Button onclick={reload} class="w-full">
				Retry
			</Button>
			<p class="text-xs text-muted-foreground">
				On Windows: Settings → Network → DNS → 1.1.1.1, then run <code>ipconfig /flushdns</code>
			</p>
		</div>
	{:else}
		<div class="w-full max-w-md space-y-4">
			{#if reason === 'loop'}
				<div class="rounded-md border border-border bg-muted/50 px-4 py-3 text-center text-sm text-muted-foreground">
					{$t('auth.notice.loop')}
				</div>
			{:else if reason === 'expired'}
				<div class="rounded-md border border-border bg-muted/50 px-4 py-3 text-center text-sm text-muted-foreground">
					{$t('auth.notice.expired')}
				</div>
			{/if}
			<ClerkLoading>
				<AuthCardSkeleton heading="h-7 w-52" sub="h-3 w-64" rows={2} />
			</ClerkLoading>
			<ClerkLoaded>
				<SignIn mode="redirect" fallbackRedirectUrl="/dashboard" forceRedirectUrl="/dashboard" signUpUrl="/signup" />
			</ClerkLoaded>
		</div>
	{/if}
</div>
