import type { RequestHandler } from '@sveltejs/kit';
import { json } from '@sveltejs/kit';
import { issueDeviceToken } from '$lib/server/app-token';

/**
 * `GET /api/mobile-token` — mint a 90-day device token for the mobile app.
 *
 * Cookie-authed (Clerk SSR via locals.auth) — same as every other BFF route.
 * The token uses the same `vat_` HMAC format as the 15-min app token, so the
 * Worker gateway verifies it with zero gateway changes. Users regenerate from
 * Settings at will; regeneration doesn't invalidate the old token (HMAC
 * statelessness) — full revocation is a INTERNAL_API_SECRET rotation.
 */
export const GET: RequestHandler = async ({ locals }) => {
	const auth = locals.auth?.();
	if (!auth?.userId) return json({ error: 'unauthorized' }, { status: 401 });

	const token = await issueDeviceToken(auth.userId);
	if (!token) return json({ error: 'token signing unavailable' }, { status: 503 });

	return json({ token, expiresInDays: 90 });
};
