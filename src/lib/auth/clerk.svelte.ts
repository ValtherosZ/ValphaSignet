import { useClerkContext } from 'svelte-clerk';

const TOKEN_REFRESH_BUFFER_MS = 10_000;

let cachedToken: string | null = null;
let cachedTokenExp = 0;
let refreshPromise: Promise<string | null> | null = null;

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
 * Reactive view over the Clerk session state.
 *
 * MUST be called during a component's initialisation (it calls Svelte
 * `getContext` under the hood, same constraint as `useClerkContext`).
 * The returned object is safe to read inside `$derived` / `$effect` blocks:
 * the getters track the underlying ClerkProvider runes so dependents
 * re-evaluate on sign-in / sign-out.
 */
export function useAuth() {
	const ctx = useClerkContext();

	return {
		/** True once ClerkJS has finished loading on the client. */
		get isLoaded() {
			return ctx.isLoaded;
		},
		/** The Clerk user id, or `null` when signed out / still loading. */
		get userId() {
			return ctx.auth.userId ?? null;
		},
		/** True only when Clerk is loaded AND a user is signed in. */
		get isSignedIn() {
			return ctx.isLoaded && !!ctx.auth.userId;
		},
		/**
		 * Resolves the active Clerk session JWT (RS256) for direct-to-engine
		 * calls, or `null` when signed out / not yet loaded. Safe to call from
		 * a `queryFn` — `ctx` is captured at component init (the
		 * `useClerkContext` constraint), while `session` is read at call time.
		 *
		 * Deduplicates concurrent calls: when multiple TanStack Query polls
		 * fire at once, only ONE token refresh POST goes to Clerk FAPI.
		 * All concurrent callers share the same in-flight promise.
		 */
		getToken(): Promise<string | null> {
			const session = ctx.session;
			if (!session) {
				cachedToken = null;
				cachedTokenExp = 0;
				refreshPromise = null;
				return Promise.resolve(null);
			}

			const now = Date.now();

			if (cachedToken && cachedTokenExp > now + TOKEN_REFRESH_BUFFER_MS) {
				return Promise.resolve(cachedToken);
			}

			if (refreshPromise) {
				return refreshPromise;
			}

			refreshPromise = session
				.getToken()
				.then((token) => {
					if (token) {
						cachedToken = token;
						cachedTokenExp = decodeExp(token);
					} else {
						cachedToken = null;
						cachedTokenExp = 0;
					}
					refreshPromise = null;
					return token;
				})
				.catch((err) => {
					refreshPromise = null;
					throw err;
				});

			return refreshPromise;
		}
	};
}
