import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	const { POSITION_LIMITS, WATCHLIST_LIMITS, ALERT_RULE_LIMITS, tierLimit } = await import(
		'@/lib/server/subscription'
	);
	try {
		const status = await getSubscriptionStatus(userId);
		// Infinity serializes as null in JSON — clients treat null as unlimited.
		return Response.json({
			status,
			limits: {
				positions: tierLimit(status, POSITION_LIMITS),
				watchlist: tierLimit(status, WATCHLIST_LIMITS),
				alertRules: tierLimit(status, ALERT_RULE_LIMITS)
			}
		});
	} catch (e) {
		console.error('[api/subscription]', e);
		return Response.json({ error: JSON.stringify(e) }, { status: 500 });
	}
};
