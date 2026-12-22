import type { RequestHandler } from '@sveltejs/kit';
import { tierLimits } from '$shared/tiers';

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	// Keep user_profiles.email in sync with Clerk (best-effort; the column is
	// the only handle admin grants have — it used to be inserted as "" and
	// never updated, so email-keyed grants silently matched zero rows).
	// Lookup + caching live in `lib/server/clerk-api` (shared client).
	const { clerkUserEmail } = await import('@/lib/server/clerk-api');
	const email = await clerkUserEmail(userId).catch(() => null);
	if (email) {
		const { syncProfileEmail } = await import('@/lib/db/user-profiles');
		await syncProfileEmail(userId, email).catch(() => {});
	}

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
		// Same answer as the Worker's /subscription: a generic 502 (the raw
		// exception went to the client here, with whatever it carried).
		return Response.json({ error: 'subscription_unavailable' }, { status: 502 });
	}
};
