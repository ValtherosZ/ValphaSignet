/**
 * Unified JSON error envelope (HONO-2).
 *
 * Every gateway failure now answers `{ "error": string }` with the correct
 * status — byte-identical to the BFF routes, and the exact shape the app's
 * api-client SDK parses into ApiError.message. Replaces the old c.text
 * plain-text bodies ('Forbidden') that clients had to special-case.
 */

/** 401 — the caller presented no valid credential (missing, malformed, expired or unknown token). The client's session recovery runs on this status, and only on it. */
export function unauthorized(): Response {
	return Response.json({ error: 'unauthorized' }, { status: 401 });
}

/**
 * 403 — the caller IS authenticated but is not allowed here: the wrong kind
 * of caller (internal secret on a user route, a Clerk user on an internal or
 * admin route) or below the required plan. Used by the kind guards below and
 * the WS handshake. Keep permission failures on 403: 403 stays reserved for
 * them on the client.
 */
export function forbidden(): Response {
	return Response.json({ error: 'forbidden' }, { status: 403 });
}

/** 429 per-user rate limit (Retry-After preserved). */
export function rateLimited(): Response {
	return Response.json({ error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': '60' } });
}

/**
 * Rate-limit rejection for WEB SOCKET handshakes. A plain 429/403 JSON is
 * INVISIBLE to the browser WebSocket API (no status/reason on handshake
 * failure) — the client just saw onerror/onclose and retried blindly, which
 * fed the handshake storm. Instead: complete the upgrade, then immediately
 * close with code 4001 — `CloseEvent.code` IS visible client-side, and the
 * shared trade hub parks the socket for the bucket window (see
 * src/lib/live/live-trade-hub.ts).
 */
export function rateLimitedWsClose(): Response {
	const pair = new WebSocketPair();
	const client = pair[0];
	const server = pair[1];
	server.accept();
	server.close(4001, 'rate_limited');
	return new Response(null, { status: 101, webSocket: client });
}

import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../index';
import type { Env } from '../env';

/**
 * Per-IP rate limit for PUBLIC surfaces (no auth wall to key by userId —
 * the Clerk FAPI relay mutations, /fx/latest, WS handshakes). Returns null
 * when the request may proceed, or a 429 response. FAIL-OPEN on binding
 * errors (same rationale as requireAuth + /auth/token): a platform blip in
 * the limiter must not take down every public route at once.
 */
export async function limitIp(env: Env, req: Request, bucket = 'ip'): Promise<Response | null> {
	const ip = req.headers.get('cf-connecting-ip') || 'unknown';
	try {
		const { success } = await env.RATE_LIMITER.limit({ key: `${bucket}:${ip}` });
		if (!success) return rateLimited();
	} catch (e) {
		console.error('[ratelimit] binding failed, failing open:', e instanceof Error ? e.message : e);
	}
	return null;
}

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

/**
 * Internal-only guard for admin routes (BFF/cron with the shared secret) —
 * a Clerk JWT must never trigger user-wide maintenance actions.
 */
export const internalOnly = createMiddleware<AppEnv>(async (c, next) => {
	const a = c.get('auth');
	if (!a || a.kind !== 'internal') return forbidden();
	await next();
});

/**
 * Admin guard for delivery-test routes (test-email/test-line/test-line-ai):
 * internal callers pass; Clerk users must be listed in ADMIN_USER_IDS —
 * otherwise any signed-in user could email every opted-in user.
 */
export const adminOnly = createMiddleware<AppEnv>(async (c, next) => {
	const a = c.get('auth');
	if (!a) return forbidden();
	if (a.kind === 'internal') return next();
	const admins = (c.env.ADMIN_USER_IDS || '')
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
	if (admins.includes(a.sub)) return next();
	return forbidden();
});

/**
 * Premium gate for the paid AI routes (earnings-insight, analyst-insight).
 * Internal callers pass. A Clerk user must be on Premium or Investor. Until
 * this existed the gate lived only in the BFF proxies, and the Worker URL
 * ships in the client bundle, so any signed-in user could call the paid
 * models directly. The lookup is STRICT: on failure it answers 503 rather
 * than reading "unknown" as "free", which would hand out paid AI and tell a
 * paying user to upgrade.
 */
export const premiumOnly = createMiddleware<AppEnv>(async (c, next) => {
	const a = c.get('auth');
	if (!a) return forbidden();
	if (a.kind === 'internal') return next();
	const { getUserSubscriptionStatusStrict } = await import('./supabase-rest');
	let status: string;
	try {
		status = await getUserSubscriptionStatusStrict(c.env, a.sub);
	} catch {
		return Response.json({ error: 'Plan lookup unavailable. Please try again shortly.' }, { status: 503 });
	}
	if (status !== 'premium' && status !== 'investor') {
		return Response.json(
			{ error: 'AI insights are available on Premium and Investor plans. Upgrade to unlock them.' },
			{ status: 403 }
		);
	}
	await next();
});
