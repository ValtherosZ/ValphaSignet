import type { RequestHandler } from '@sveltejs/kit';
import { getAuthUserId } from '@/lib/server/auth';
import { engineUrl, engineSecret } from '@/lib/server/engine';

export const GET: RequestHandler = async (event) => {
	const userId = getAuthUserId(event);
	if (!userId) {
		return Response.json({ error: 'unauthorized' }, { status: 401 });
	}

	const base = engineUrl();
	const secret = engineSecret();
	if (!base || !secret) {
		return Response.json({ error: 'engine not configured' }, { status: 503 });
	}

	try {
		const res = await fetch(`${base}/admin/warm-runs`, {
			headers: { Authorization: `Bearer ${secret}` },
			signal: AbortSignal.timeout(10_000),
		});
		if (!res.ok) {
			return Response.json({ error: `engine ${res.status}` }, { status: 502 });
		}
		const runs = await res.json();
		return Response.json(runs);
	} catch (e: any) {
		return Response.json({ error: e?.message || 'engine unreachable' }, { status: 502 });
	}
};
