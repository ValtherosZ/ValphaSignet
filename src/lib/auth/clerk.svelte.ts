import { useClerkContext } from 'svelte-clerk';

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
		 */
		getToken(): Promise<string | null> {
			const session = ctx.session;
			if (!session) return Promise.resolve(null);
			return session.getToken();
		}
	};
}
