import {
	createQuery,
	type CreateQueryOptions,
	type CreateQueryResult,
	type DefaultError,
	type QueryKey
} from '@tanstack/svelte-query';
import { useAuth } from '$lib/auth/clerk.svelte';

/**
 * Wrap `createQuery` so the query:
 *   1. Stays disabled until Clerk reports a signed-in user.
 *   2. Has its key auto-prefixed with `['auth', userId]` for per-user cache
 *      isolation. When the user signs out, `+layout.svelte` calls
 *      `queryClient.clear()` so this cache never leaks across accounts.
 *   3. Re-evaluates whenever `userId` changes (sign-in / sign-out / account
 *      switch) because the Accessor passed to `createQuery` re-runs.
 *
 * MUST be called during a component's initialisation (it calls `useAuth` →
 * `useClerkContext` → Svelte `getContext`).
 *
 * The `build` callback receives a non-null `userId` so callers can scope
 * `queryFn` payloads (e.g. include it in a header) without null-checks.
 *
 * Mutations are deliberately NOT wrapped: they are user-triggered, so the
 * component can guard the call site with `auth.isSignedIn` for UX, and the
 * backend re-validates auth on every request anyway.
 */
export function createAuthQuery<TQueryFnData = unknown, TError = DefaultError, TData = TQueryFnData>(
	build: (userId: string) => CreateQueryOptions<TQueryFnData, TError, TData>
): CreateQueryResult<TData, TError> {
	const auth = useAuth();

	return createQuery<TQueryFnData, TError, TData>(() => {
		const userId = auth.userId;
		if (!userId) {
			return {
				queryKey: ['auth', 'unauthenticated'] as QueryKey,
				enabled: false
			} as CreateQueryOptions<TQueryFnData, TError, TData>;
		}

		const opts = build(userId);
		const innerKey = opts.queryKey ?? [];
		return {
			...opts,
			queryKey: ['auth', userId, ...innerKey] as QueryKey,
			enabled: auth.isSignedIn && (opts.enabled ?? true)
		};
	});
}
