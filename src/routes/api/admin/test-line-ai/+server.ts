import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

/**
 * `POST /api/admin/test-line-ai?symbol=NVDA` — triggers the gateway's real
 * AI-insight LINE delivery test on behalf of the signed-in user.
 *
 * Auth model (the "new JWT on BFF" path): instead of the raw
 * INTERNAL_API_SECRET, this mints a 15-min `vat_` app token for the Clerk
 * userId (`issueAppToken`) and presents it as the gateway bearer. The
 * Worker verifies it via `verifyAppToken` → `{ kind: 'clerk', sub }`, so
 * the call is user-scoped even though it originates server-side.
 */
export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const { issueAppToken } = await import('@/lib/server/app-token');
	const token = await issueAppToken(userId);
	if (!token) {
		return Response.json({ error: 'INTERNAL_API_SECRET not configured' }, { status: 503 });
	}

	const worker = (env.WORKER_URL || env.VITE_WORKER_URL || '').replace(/\/+$/, '');
	if (!worker) return Response.json({ error: 'WORKER_URL not configured' }, { status: 503 });

	const symbol = event.url.searchParams.get('symbol') || 'NVDA';
	const target = event.url.searchParams.get('userId');
	const qs = new URLSearchParams({ symbol });
	if (target) qs.set('userId', target);

	try {
		const res = await fetch(`${worker}/test-line-ai?${qs}`, {
			headers: { Authorization: `Bearer ${token}` },
			signal: AbortSignal.timeout(30_000)
		});
		return Response.json(await res.json(), { status: res.status });
	} catch {
		return Response.json({ error: 'gateway unreachable' }, { status: 502 });
	}
};
