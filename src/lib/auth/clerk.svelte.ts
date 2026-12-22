import { useClerkContext } from 'svelte-clerk';
import { createTokenStore } from './app-token-store';

const workerUrl = (typeof window !== 'undefined' && import.meta.env.VITE_WORKER_URL) || '';

/**
 * Exchange a Clerk JWT for a 15-min app token via the Worker.
 * The app token is used for all subsequent Worker requests,
 * reducing Clerk token refreshes from every ~50s to every ~15min.
 *
 * Resolves null whenever no app token was obtained (Worker not configured,
 * network error, non-2xx) — the caller then uses the Clerk JWT as-is.
 */
async function exchangeForAppToken(clerkJwt: string): Promise<{ token: string; expiresAt: number } | null> {
	if (!workerUrl) return null; // fallback to Clerk JWT if Worker not configured
	try {
		const res = await fetch(`${workerUrl.replace(/\/+$/, '')}/auth/token`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${clerkJwt}` },
			signal: AbortSignal.timeout(10_000)
		});
		if (!res.ok) {
			// Silent fallback = silent storm: every getToken() then refreshes the
			// 60s Clerk JWT directly (the "heavy Clerk token calls" signature).
			// Leave a vercel-logs trail so the degraded mode is observable.
			void fetch('/api/client-error', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					kind: 'app-token-exchange-failed',
					message: `POST /auth/token → ${res.status}; falling back to raw Clerk JWT`,
					location: location.pathname
				})
			}).catch(() => {});
			return null;
		}
		const data = (await res.json()) as { token?: string; expiresAt?: number };
		if (data.token && data.expiresAt) return { token: data.token, expiresAt: data.expiresAt };
	} catch {
		// network error — fallback to Clerk JWT
	}
	return null;
}

// ONE token cache per tab (module-level): when several TanStack Query polls
// fire at once, only ONE refresh reaches Clerk. The caching and account-switch
// rules live in app-token-store.ts (unit-tested); this module only wires it.
let store: ReturnType<typeof createTokenStore> | null = null;
function getTokenStore(): ReturnType<typeof createTokenStore> {
	if (!store) {
		store = createTokenStore({
			exchange: exchangeForAppToken,
			onRefreshError: (err) =>
				// NEVER reject: ~12 queryFns `await auth.getToken()` and all of
				// them degrade gracefully on null (skip fetch / BFF cookie
				// fallback), but a rejection fails every query at once and
				// opens the quotes circuit breaker. A Clerk refresh failure
				// (network blip, woken tab with a dead session, multi-tab
				// lock contention) is transient — the store clears its caches
				// and resolves null.
				console.warn('[auth] Clerk token refresh failed:', err instanceof Error ? err.message : err)
		});
	}
	return store;
}

/**
 * Reactive view over the Clerk session state.
 *
 * MUST be called during a component's initialisation (it calls Svelte
 * `getContext` under the hood, same constraint as `useClerkContext`).
 */
export function useAuth() {
	const ctx = useClerkContext();

	return {
		get isLoaded() {
			return ctx.isLoaded;
		},
		get userId() {
			return ctx.auth.userId ?? null;
		},
		get isSignedIn() {
			return ctx.isLoaded && !!ctx.auth.userId;
		},
		/**
		 * Resolves a token for Worker API calls. Returns a 15-min app token
		 * when available (reduces Clerk refreshes 18x). Falls back to the
		 * raw Clerk JWT if the exchange fails.
		 *
		 * NEVER rejects: on any failure it resolves null, which every call
		 * site already handles (skip fetch / BFF cookie fallback).
		 */
		async getToken(): Promise<string | null> {
			// The caller's session and user id are read on EVERY call, so the
			// shared store always follows the live Clerk state of whoever is
			// asking — never a stale component's.
			return getTokenStore().getToken({ session: ctx.session ?? null, userId: ctx.auth.userId ?? null });
		}
	};
}
