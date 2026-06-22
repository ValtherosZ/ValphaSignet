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
		}
	};
}
