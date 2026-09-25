<script lang="ts">
	import { browser } from '$app/environment';
	import { invalidateAll } from '$app/navigation';
	import { useClerkContext } from 'svelte-clerk';
	import { setUnauthorizedHandler } from '$lib/api-client/index';
	import { recordAuth401Bounce, AUTH_BOUNCE_LIMIT } from '$lib/auth/auth-bounce';

	/**
	 * Session-expiry recovery (browser side of the api-client 401 hook).
	 *
	 * HEAL first: the common idle case is a stale 60s Clerk JWT / expired
	 * app token with a still-refreshable session. `session.getToken()`
	 * forces the ClerkJS refresh (which settles the __session cookie);
	 * `invalidateAll()` then re-runs the server loads with the live
	 * session — recovery with zero navigation. Only when no session can
	 * be refreshed do we redirect, counting attempts: at the limit the
	 * client-side session is a zombie that would ping-pong /login ↔ app
	 * forever (the "still loops after idle" case), so we sign out —
	 * clearing it — and land on the sign-in card with a reason.
	 */
	const ctx = useClerkContext();

	// 10s: each heal is a raw ClerkJS refresh (FAPI call) — during an outage
	// the 5s cadence was a major contributor to "heavy Clerk traffic".
	const THROTTLE_MS = 10_000;

	let lastHandledAt = 0;
	let busy = false;

	if (browser) {
		setUnauthorizedHandler((path) => void handleUnauthorized(path));
	}

	async function handleUnauthorized(path: string): Promise<void> {
		const now = Date.now();
		// One recovery attempt per burst of parallel 401s; `busy` keeps the
		// async heal from re-entering while a refresh is in flight.
		if (busy || now - lastHandledAt < THROTTLE_MS) return;
		lastHandledAt = now;
		busy = true;
		try {
			const bounces = recordAuth401Bounce();

			// Heal path — bounded by the bounce limit so a session the SERVER
			// keeps rejecting can't loop quiet invalidateAll() calls forever.
			// From the SECOND consecutive heal, surface it (visible BEFORE the
			// terminal trip) — a heal that keeps "succeeding" while 401s keep
			// coming is the silent zombie-session signature.
			const session = ctx.session;
			if (session && bounces < AUTH_BOUNCE_LIMIT) {
				if (bounces >= 2) reportHealLoop(path, bounces);
				try {
					const token = await session.getToken();
					if (token) {
						await invalidateAll();
						return;
					}
				} catch {
					/* refresh rejected — fall through to the redirect path */
				}
			}

			if (bounces >= AUTH_BOUNCE_LIMIT) {
				reportLoop(path, bounces);
				try {
					await ctx.clerk?.signOut();
				} catch {
					/* best-effort — the /login card still works signed-in */
				}
				window.location.assign('/login?reason=loop');
			} else {
				window.location.assign('/login?reason=expired');
			}
		} finally {
			busy = false;
		}
	}

	/**
	 * Pre-terminal visibility: 2+ heals inside the window means the session
	 * is stuck in heal cycles. Warning level — check Sentry with the
	 * All-Events filter (an Errors-only view hides it).
	 */
	function reportHealLoop(path: string, bounces: number): void {
		const message = `auth-heal-loop: ${bounces} consecutive heals (last 401: ${path})`;
		import('@sentry/sveltekit')
			.then((Sentry) => Sentry.captureMessage(message, 'warning'))
			.catch(() => {});
	}

	/**
	 * Make the loop visible where it previously wasn't (Sentry captures
	 * thrown errors, not handled 401s): the [client-error] channel puts a
	 * line in `vercel logs`, and captureMessage finally lands it in Sentry.
	 */
	function reportLoop(path: string, bounces: number): void {
		const message = `auth-bounce-loop: ${bounces}x 401 recovery (last: ${path})`;
		void fetch('/api/client-error', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ kind: 'auth-bounce-loop', message, location: location.href })
		}).catch(() => {});
		import('@sentry/sveltekit')
			.then((Sentry) => Sentry.captureMessage(message, 'warning'))
			.catch(() => {});
	}
</script>

<!-- Recovery logic only — renders nothing. -->
