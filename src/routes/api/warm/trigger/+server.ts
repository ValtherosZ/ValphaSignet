import type { RequestHandler } from '@sveltejs/kit';
import { getAuthUserId } from '@/lib/server/auth';
import { workerRefresh } from '@/lib/server/worker';

export const POST: RequestHandler = async (event) => {
	const userId = getAuthUserId(event);
	if (!userId) {
		return Response.json({ error: 'unauthorized' }, { status: 401 });
	}

	// Force-refresh the edge gateway's D1 quote cache (ignores market hours).
	// Replaces the old `warmQuotes()` proxy to the Rust engine's /admin/refresh.
	const result = await workerRefresh();
	if (!result) {
		return Response.json({ ok: false, error: 'gateway unavailable' }, { status: 502 });
	}
	return Response.json(result, { status: result.ok ? 200 : 500 });
};
