import { useClerkContext } from 'svelte-clerk';

const TOKEN_REFRESH_BUFFER_MS = 10_000;
const APP_TOKEN_TTL_BUFFER_MS = 60_000; // refresh app token 1 min before expiry

const workerUrl = (typeof window !== 'undefined' && import.meta.env.VITE_WORKER_URL) || '';

// App token cache (module-level — shared across all callers in the tab)
let cachedAppToken: string | null = null;
let cachedAppTokenExp = 0;

// Clerk JWT refresh dedup
let clerkToken: string | null = null;
let clerkTokenExp = 0;
let refreshPromise: Promise<string | null> | null = null;

// App-token exchange dedup — without this, every concurrent caller that
// finds the app token expired fires its own POST /auth/token (the refresh
// dedup above only guards the Clerk-JWT path).
let exchangePromise: Promise<string | null> | null = null;

// Which user the cached tokens belong to. The caches only used to be cleared
// when getToken() ran without a session — but while signed out nothing calls
// getToken(), so user A's still-valid 15-min app token survived sign-out and
// was handed to user B after an account switch in the same tab.
let cachedTokenSub: string | null = null;

function decodeExp(jwt: string): number {
	try {
		const parts = jwt.split('.');
		if (parts.length !== 3) return 0;
		let s = parts[1].replace(/-/g, '+').replace(/_/g, '/');
		while (s.length % 4) s += '=';
		const payload = JSON.parse(atob(s));
		return typeof payload.exp === 'number' ? payload.exp * 1000 : 0;
	} catch {
		return 0;
	}
}

/**
 * Exchange a Clerk JWT for a 15-min app token via the Worker.
 * The app token is used for all subsequent Worker requests,
 * reducing Clerk token refreshes from every ~50s to every ~15min.
 */
async function exchangeForAppToken(clerkJwt: string): Promise<string | null> {
	if (!workerUrl) return clerkJwt; // fallback to Clerk JWT if Worker not configured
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
			return clerkJwt; // fallback to Clerk JWT
		}
		const data = (await res.json()) as { token?: string; expiresAt?: number };
		if (data.token && data.expiresAt) {
			cachedAppToken = data.token;
			cachedAppTokenExp = data.expiresAt;
			return data.token;
		}
	} catch {
		// network error — fallback to Clerk JWT
	}
	return clerkJwt;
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
		 * site already handles (skip fetch / BFF cookie fallback). A Clerk
		 * refresh rejection must not fail every TanStack query at once.
		 *
		 * Deduplicates concurrent calls: when multiple TanStack Query polls
		 * fire at once, only ONE token refresh goes to Clerk.
		 */
		async getToken(): Promise<string | null> {
			const session = ctx.session;
			const currentSub = ctx.auth.userId ?? null;
			if (!session) {
				cachedAppToken = null;
				cachedAppTokenExp = 0;
				clerkToken = null;
				clerkTokenExp = 0;
				refreshPromise = null;
				exchangePromise = null;
				cachedTokenSub = null;
				return null;
			}

			// Pin the token caches to the signed-in user: if the user changed
			// (sign-out → sign-in as another account in the same tab), drop the
			// previous user's still-valid tokens instead of reusing them.
			if (cachedTokenSub !== currentSub) {
				cachedAppToken = null;
				cachedAppTokenExp = 0;
				clerkToken = null;
				clerkTokenExp = 0;
				cachedTokenSub = currentSub;
			}

			const now = Date.now();

			// 1. Return cached app token if still valid (15-min window)
			if (cachedAppToken && cachedAppTokenExp > now + APP_TOKEN_TTL_BUFFER_MS) {
				return cachedAppToken;
			}

			// 2. If we have a valid Clerk JWT, exchange it for a fresh app token
			//    (deduped — concurrent polls share one exchange)
			if (clerkToken && clerkTokenExp > now + TOKEN_REFRESH_BUFFER_MS) {
				if (!exchangePromise) {
					exchangePromise = exchangeForAppToken(clerkToken).finally(() => {
						exchangePromise = null;
					});
				}
				return exchangePromise;
			}

			// 3. Need a fresh Clerk JWT — dedup concurrent callers
			if (refreshPromise) {
				return refreshPromise;
			}

			refreshPromise = session
				.getToken()
				.then(async (token) => {
					if (token) {
						clerkToken = token;
						clerkTokenExp = decodeExp(token);
						// Exchange for app token (reduces future Clerk refreshes)
						return exchangeForAppToken(token);
					}
					cachedAppToken = null;
					cachedAppTokenExp = 0;
					clerkToken = null;
					clerkTokenExp = 0;
					return null;
				})
				.catch((err) => {
					// NEVER reject: ~12 queryFns `await auth.getToken()` and all of
					// them degrade gracefully on null (skip fetch / BFF cookie
					// fallback), but a rejection fails every query at once and
					// opens the quotes circuit breaker. A Clerk refresh failure
					// (network blip, woken tab with a dead session, multi-tab
					// lock contention) is transient — clear caches, return null.
					console.warn('[auth] Clerk token refresh failed:', err instanceof Error ? err.message : err);
					cachedAppToken = null;
					cachedAppTokenExp = 0;
					clerkToken = null;
					clerkTokenExp = 0;
					return null;
				})
				.finally(() => {
					refreshPromise = null;
				});

			return refreshPromise;
		}
	};
}
