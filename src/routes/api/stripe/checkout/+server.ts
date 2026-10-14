import type { RequestHandler } from '@sveltejs/kit';
import { getStripe, PRICE_IDS } from '@/lib/server/stripe';
import { getAuthUserId } from '@/lib/server/auth';
import { getUserEmail } from '@/lib/server/clerk-user';

/**
 * `POST /api/stripe/checkout` — create a subscription Checkout Session.
 * Body: `{ plan: 'premium'|'investor', cadence?: 'monthly'|'yearly' }`.
 *
 * Returns `{ url }` (Stripe Checkout redirect). `client_reference_id` carries
 * the Clerk user id so the webhook can map the subscription back to the user;
 * `customer_email` is prefilled for a smoother checkout.
 */
export const POST: RequestHandler = async (event) => {
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const body = await event.request.json().catch(() => ({}));
	const plan = body.plan;
	const cadence = body.cadence === 'yearly' ? 'yearly' : 'monthly';
	if (plan !== 'premium' && plan !== 'investor') {
		return Response.json({ error: 'Unknown plan. Available plans: Premium and Investor.' }, { status: 400 });
	}

	const priceId =
		plan === 'investor'
			? cadence === 'yearly'
				? PRICE_IDS.investorYearly()
				: PRICE_IDS.investorMonthly()
			: cadence === 'yearly'
				? PRICE_IDS.premiumYearly()
				: PRICE_IDS.premiumMonthly();
	if (!priceId) {
		return Response.json({ error: 'Price not configured for this plan/cadence' }, { status: 503 });
	}

	// Prefill the email when resolvable (best-effort — not required).
	let customer_email: string | undefined;
	try {
		customer_email = (await getUserEmail(userId)) ?? undefined;
	} catch {
		/* Stripe can still collect it inline */
	}

	const origin = event.url.origin;
	try {
		const session = await getStripe().checkout.sessions.create({
			mode: 'subscription',
			line_items: [{ price: priceId, quantity: 1 }],
			client_reference_id: userId,
			...(customer_email ? { customer_email } : {}),
			subscription_data: { metadata: { userId } },
			success_url: `${origin}/settings?upgraded=1`,
			cancel_url: `${origin}/pricing?canceled=1`,
		});
		return Response.json({ url: session.url });
	} catch (e: any) {
		console.error('[stripe/checkout]', e?.message || e);
		return Response.json({ error: 'Failed to create checkout session' }, { status: 500 });
	}
};
