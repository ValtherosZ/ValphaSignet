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

import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../index';

/**
 * Clerk-only guard for user-scoped routes — folds the 15x copy-pasted
 * `if (a.kind !== 'clerk') return forbidden()` lines into middleware. The
 * internal secret must not read/mutate arbitrary users' data; handler
 * receives the verified `sub` directly (typed string, no narrowing needed).
 */
export const clerkOnly = createMiddleware<AppEnv>(async (c, next) => {
	const a = c.get('auth');
	if (!a || a.kind !== 'clerk') return forbidden();
	c.set('clerkSub', a.sub);
	await next();
});
