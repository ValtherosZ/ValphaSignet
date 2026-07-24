/**
 * `POST /auth/token` — exchange a Clerk JWT for a long-lived app token.
 *
 * The client sends its Clerk session JWT in the Authorization header.
 * The Worker verifies it (via existing verifyClerkJwt), then issues a
 * 15-minute HMAC-signed app token. The client uses this app token for
 * all subsequent Worker requests, reducing Clerk token refreshes from
 * every ~50s to every ~15min.
 */
import type { Env } from '../env';
import { verifyClerkJwt } from '../auth';
import { issueAppToken } from '../lib/app-token';

export async function handleAuthToken(env: Env, authorization: string | undefined): Promise<Response> {
	if (!authorization) {
		return Response.json({ error: 'missing authorization' }, { status: 401 });
	}

	const m = /^Bearer\s+(.+)$/i.exec(authorization);
	if (!m) {
		return Response.json({ error: 'invalid authorization' }, { status: 401 });
	}
	const clerkJwt = m[1].trim();

	// Skip if it's already an app token (client might re-send)
	if (clerkJwt.startsWith('vat_')) {
		return Response.json({ error: 'send Clerk JWT, not app token' }, { status: 400 });
	}

	// Verify the Clerk JWT
	const claims = await verifyClerkJwt(clerkJwt, env);
	if (!claims || !claims.sub) {
		return Response.json({ error: 'invalid Clerk JWT' }, { status: 401 });
	}

	// Issue app token
	const { token, expiresAt } = await issueAppToken(env, claims.sub);

	return Response.json({ token, expiresAt });
}
