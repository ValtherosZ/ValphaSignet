import type { RequestEvent } from '@sveltejs/kit';

/**
 * Resolve the authenticated Clerk user id for a request.
 *
 * SECURITY: the `x-clerk-user-id` header fallback is spoofable by anyone and
 * MUST never authenticate a production request — it exists only for local dev
 * without a real Clerk session (`import.meta.env.DEV` is compile-time, so the
 * branch is stripped from the production bundle entirely).
 */
export function getAuthUserId(event: RequestEvent): string | undefined {
	const auth = event.locals.auth?.();
	if (auth?.userId) return auth.userId;
	if (import.meta.env.DEV) {
		return event.request.headers.get('x-clerk-user-id') ?? undefined;
	}
	return undefined;
}
