import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

/**
 * `GET /api/admin/test-email?to=you@example.com` — triggers the gateway's
 * alert-email delivery test on behalf of the signed-in user. GET (unlike the
 * POST test-line-ai sibling) so it can be pasted straight into the address
 * bar. Same auth model: 15-min `vat_` app token instead of the raw
 * INTERNAL_API_SECRET.
 */
export const GET: RequestHandler = async (event) => {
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

	const qs = new URLSearchParams();
	const to = event.url.searchParams.get('to');
	if (to) qs.set('to', to);

	try {
		const res = await fetch(`${worker}/test-email?${qs}`, {
			headers: { Authorization: `Bearer ${token}` },
			signal: AbortSignal.timeout(30_000)
		});
		return Response.json(await res.json(), { status: res.status });
	} catch {
		return Response.json({ error: 'gateway unreachable' }, { status: 502 });
	}
};
