import type { RequestEvent } from '@sveltejs/kit';

/**
 * Resolve the authenticated Clerk user id for a request.
 * Falls back to the `x-clerk-user-id` header (local dev without a real Clerk session).
 */
export function getAuthUserId(event: RequestEvent): string | undefined {
	const auth = event.locals.auth?.();
	if (auth?.userId) return auth.userId;
	return event.request.headers.get('x-clerk-user-id') ?? undefined;
}
