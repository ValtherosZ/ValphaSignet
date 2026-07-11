import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	try {
		const status = await getSubscriptionStatus(userId);
		return Response.json({ status });
	} catch (e) {
		console.error('[api/subscription]', e);
		return Response.json({ error: JSON.stringify(e) }, { status: 500 });
	}
};
