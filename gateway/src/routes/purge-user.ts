/**
 * `POST /admin/purge-user` — delete a user's rows from Worker D1 storage.
 *
 * Internal-only (BFF account-deletion flow calls this with the shared
 * INTERNAL_API_SECRET). Purges `economic_alerts_sent` — the only D1 table
 * keyed by user_id. Market-data caches contain no personal data.
 */
import type { Env } from '../env';

export async function handlePurgeUser(env: Env, request: Request): Promise<Response> {
	let userId: string | null = null;
	try {
		const body = (await request.json()) as { userId?: unknown };
		if (typeof body.userId === 'string' && body.userId) userId = body.userId;
	} catch {
		// fall through to the 400 below
	}
	if (!userId) {
		return Response.json({ error: 'userId required' }, { status: 400 });
	}

	// A failed purge must NOT answer ok. The BFF records `res.ok` as
	// "purged", so a swallowed D1 error reported a complete erasure while
	// these user-keyed rows survived it.
	try {
		const res = await env.DB
			.prepare('DELETE FROM economic_alerts_sent WHERE user_id = ?')
			.bind(userId)
			.run();
		if (!res.success) throw new Error(res.error ?? 'D1 delete reported failure');
		return Response.json({ purged: res.meta.changes ?? 0 });
	} catch (e) {
		console.error('[purge-user] D1 delete failed:', e instanceof Error ? e.message : e);
		return Response.json({ error: 'purge_failed' }, { status: 500 });
	}
}
