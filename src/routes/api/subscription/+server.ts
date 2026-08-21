import type { RequestHandler } from '@sveltejs/kit';
import { tierLimits } from '$shared/tiers';

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'forbidden' }, { status: 403 });
	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	try {
		const status = await getSubscriptionStatus(userId);
		// Shared wire format: null = unlimited (same shape the gateway's
		// /subscription returns via the same module).
		return Response.json({
			status,
			limits: tierLimits(status)
		});
	} catch (e) {
		console.error('[api/subscription]', e);
		return Response.json({ error: JSON.stringify(e) }, { status: 500 });
	}
};
