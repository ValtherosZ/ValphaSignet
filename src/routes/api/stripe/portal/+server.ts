import type { RequestHandler } from '@sveltejs/kit';
import { getStripe } from '@/lib/server/stripe';
import { getAuthUserId } from '@/lib/server/auth';
import { getUserProfile } from '@/lib/db/user-profiles';

/**
 * `POST /api/stripe/portal` — Stripe billing portal session so a subscriber
 * can manage their payment method, upgrade/downgrade, or cancel on their own.
 * Returns `{ url }`. Requires the user to already have a Stripe customer id
 * (i.e. they've subscribed at least once).
 */
export const POST: RequestHandler = async (event) => {
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const profile = await getUserProfile(userId);
	const customerId = profile?.stripe_customer_id;
	if (!customerId) {
		return Response.json({ error: 'No subscription to manage' }, { status: 400 });
	}

	try {
		const session = await getStripe().billingPortal.sessions.create({
			customer: customerId,
			return_url: `${event.url.origin}/settings`,
		});
		return Response.json({ url: session.url });
	} catch (e: any) {
		console.error('[stripe/portal]', e?.message || e);
		return Response.json({ error: 'Failed to open billing portal' }, { status: 500 });
	}
};
