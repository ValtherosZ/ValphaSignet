/**
 * Unified JSON error envelope (HONO-2).
 *
 * Every gateway failure now answers `{ "error": string }` with the correct
 * status — byte-identical to the BFF routes, and the exact shape the app's
 * api-client SDK parses into ApiError.message. Replaces the old c.text
 * plain-text bodies ('Forbidden') that clients had to special-case.
 */

/** 403 auth wall — used by requireAuth, clerk-kind guards, and the WS handshake. */
export function forbidden(): Response {
	return Response.json({ error: 'forbidden' }, { status: 403 });
}

/** 429 per-user rate limit (Retry-After preserved). */
export function rateLimited(): Response {
	return Response.json({ error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '60' } });
}
