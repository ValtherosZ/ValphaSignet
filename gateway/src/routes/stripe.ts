/**
 * Stripe BFF routes (checkout / portal / webhook).
 *
 * Mirrors the retired SvelteKit `/api/stripe/*` trio:
 *   - POST /stripe/checkout  (Clerk-auth) → subscription Checkout Session
 *   - POST /stripe/portal    (Clerk-auth) → billing portal (manage/cancel)
 *   - POST /stripe/webhook   (signature)  → subscription lifecycle →
 *                                           Supabase user_profiles sync
 *
 * Redirect URLs are built from `SITE_ORIGIN` (the Worker only serves the
 * known site origins via CORS, so this can't be poisoned per-request).
 */
import type { Env } from '../env';
import {
	StripeError,
	createCheckoutSession,
	createPortalSession,
	retrieveSubscription,
	verifyStripeSignature,
	priceIdToTier,
	type StripeSubscription
} from '../lib/stripe';
import { getUserEmail } from '../lib/email-push';
import {
	SupabaseRestError,
	getUserStripeCustomer,
	findUserIdByStripeCustomer,
	updateUserProfile
} from '../lib/supabase-rest';
import * as Sentry from '@sentry/cloudflare';

/**
 * `POST /stripe/checkout` — body `{ plan, cadence }`.
 * Both `premium` and `investor` are self-serve. `client_reference_id` +
 * subscription metadata carry the Clerk user id so the webhook can map the
 * subscription back to the user.
 */
export async function handleStripeCheckout(env: Env, userId: string, req: Request): Promise<Response> {
	const body = (await req.json().catch(() => ({}))) as { plan?: string; cadence?: string };
	const plan = body.plan;
	const cadence = body.cadence === 'yearly' ? 'yearly' : 'monthly';
	if (plan !== 'premium' && plan !== 'investor') {
		return Response.json(
			{ error: 'Unknown plan. Available plans: Premium and Investor.' },
			{ status: 400 }
		);
	}

	const priceId =
		plan === 'investor'
			? cadence === 'yearly'
				? env.STRIPE_PRICE_INVESTOR_YEARLY
				: env.STRIPE_PRICE_INVESTOR_MONTHLY
			: cadence === 'yearly'
				? env.STRIPE_PRICE_PREMIUM_YEARLY
				: env.STRIPE_PRICE_PREMIUM_MONTHLY;
	if (!priceId) {
		return Response.json({ error: 'Price not configured for this plan/cadence' }, { status: 503 });
	}

	const origin = env.SITE_ORIGIN || 'https://valphasignet.xyz';

	// Best-effort email prefill (Clerk Backend API, cached in-isolate).
	const customerEmail = await getUserEmail(env, userId).catch(() => null) ?? undefined;

	try {
		const session = await createCheckoutSession(env, {
			priceId,
			userId,
			customerEmail: customerEmail || undefined,
			successUrl: `${origin}/settings?upgraded=1`,
			cancelUrl: `${origin}/pricing?canceled=1`
		});
		return Response.json({ url: session.url });
	} catch (e) {
		console.error('[stripe/checkout]', e instanceof Error ? e.message : e);
		const status = e instanceof StripeError ? e.status : 500;
		return Response.json({ error: 'Failed to create checkout session' }, { status });
	}
}

/**
 * `POST /stripe/portal` — billing-portal session so a subscriber can manage
 * their payment method, upgrade/downgrade, or cancel on their own.
 * Requires an existing stripe_customer_id (i.e. subscribed at least once).
 */
export async function handleStripePortal(env: Env, userId: string): Promise<Response> {
	let customerId: string | null;
	try {
		customerId = await getUserStripeCustomer(env, userId);
	} catch (e) {
		// Supabase down — distinguishable from "never subscribed" so the user
		// gets a retryable 503 instead of a misleading 400.
		console.error('[stripe/portal] profile lookup failed:', e instanceof Error ? e.message : e);
		return Response.json({ error: 'Profile lookup failed, try again' }, { status: 503 });
	}
	if (!customerId) {
		return Response.json({ error: 'No subscription to manage' }, { status: 400 });
	}

	const origin = env.SITE_ORIGIN || 'https://valphasignet.xyz';
	try {
		const session = await createPortalSession(env, customerId, `${origin}/settings`);
		return Response.json({ url: session.url });
	} catch (e) {
		console.error('[stripe/portal]', e instanceof Error ? e.message : e);
		const status = e instanceof StripeError ? e.status : 500;
		return Response.json({ error: 'Failed to open billing portal' }, { status });
	}
}

/**
 * `POST /stripe/webhook` — Stripe-signature-verified lifecycle events.
 *
 * No Clerk auth (Stripe signs the body). Same event handling as the
 * SvelteKit webhook:
 *   - checkout.session.completed → store customer + subscription ids
 *   - customer.subscription.updated / .deleted → tier from price when
 *     active/trialing, else 'free'
 *   - invoice.paid / invoice.payment_succeeded → re-retrieve + re-sync
 *
 * Handler errors are logged but answered 200 so Stripe doesn't retry-attack
 * a transient Supabase blip.
 */
export async function handleStripeWebhook(env: Env, req: Request): Promise<Response> {
	if (!env.STRIPE_WEBHOOK_SECRET) {
		return Response.json({ error: 'webhook secret not configured' }, { status: 500 });
	}

	const rawBody = await req.text();
	const sig = req.headers.get('stripe-signature') || '';

	const ok = await verifyStripeSignature(env.STRIPE_WEBHOOK_SECRET, sig, rawBody);
	if (!ok) {
		console.error('[stripe/webhook] signature verification failed');
		return Response.json({ error: 'Invalid signature' }, { status: 400 });
	}

	// A signature-verified body is JSON by contract. A malformed one is a
	// bad request, not an outage: it used to throw out of the handler as a
	// 500, which asks Stripe to retry a request that can never parse.
	let event: { type: string; data: { object: unknown } };
	try {
		event = JSON.parse(rawBody) as { type: string; data: { object: unknown } };
	} catch {
		console.error('[stripe/webhook] malformed event payload');
		return Response.json({ error: 'Malformed event payload' }, { status: 400 });
	}

	try {
		switch (event.type) {
			case 'checkout.session.completed': {
				const cs = event.data.object as {
					client_reference_id?: string | null;
					metadata?: Record<string, string> | null;
					customer?: string | { id: string } | null;
					subscription?: string | { id: string } | null;
				};
				const userId = cs.client_reference_id || cs.metadata?.userId;
				const customerId = cs.customer ? (typeof cs.customer === 'string' ? cs.customer : cs.customer.id) : null;
				const subId = cs.subscription ? (typeof cs.subscription === 'string' ? cs.subscription : cs.subscription.id) : null;
				if (userId && customerId) {
					await updateUserProfile(env, userId, {
						stripe_customer_id: customerId,
						...(subId ? { stripe_subscription_id: subId } : {})
					});
					// Belt-and-suspenders: flip the tier NOW by re-retrieving the
					// subscription instead of waiting for subscription.updated /
					// invoice.paid — a narrow webhook event list would otherwise
					// leave a paying user on 'free' until the next lifecycle event.
					// A retrieve failure here is transient (Stripe 5xx/network) and
					// falls through to the 500-retry path below.
					if (subId) {
						await syncSubscription(env, await retrieveSubscription(env, subId));
					}
				}
				break;
			}

			case 'customer.subscription.created':
			case 'customer.subscription.updated':
			case 'customer.subscription.deleted': {
				await syncSubscription(env, event.data.object as StripeSubscription);
				break;
			}

			case 'invoice.paid':
			case 'invoice.payment_succeeded': {
				const inv = event.data.object as { subscription?: string | { id: string } | null };
				const subId = inv.subscription ? (typeof inv.subscription === 'string' ? inv.subscription : inv.subscription.id) : null;
				if (subId) {
					const sub = await retrieveSubscription(env, subId).catch(() => null);
					if (sub) await syncSubscription(env, sub);
				}
				break;
			}

			default:
				break;
		}
	} catch (e) {
		console.error('[stripe/webhook] handler error:', event.type, e instanceof Error ? e.message : e);
		// Report it: on the non-retriable path below nothing is ever retried,
		// so a dropped tier update was otherwise invisible.
		Sentry.withScope((scope) => {
			scope.setTag('layer', 'stripe-webhook');
			scope.setContext('event', { type: event.type });
			Sentry.captureException(e);
		});
		// Infrastructure failures (Supabase down, Stripe unreachable/5xx) must
		// answer 500 so Stripe retries with backoff — that retry schedule is the
		// recovery path for a dropped tier update. Benign logic errors stay 200
		// so Stripe doesn't hammer a permanent failure.
		const retriable =
			e instanceof SupabaseRestError || (e instanceof StripeError && e.status >= 500);
		if (retriable) {
			return Response.json({ error: 'transient infrastructure failure' }, { status: 500 });
		}
	}

	return Response.json({ received: true });
}

/** Apply a subscription's state to the linked user's profile. */
async function syncSubscription(env: Env, sub: StripeSubscription): Promise<void> {
	const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
	if (!customerId) return;

	const tier =
		sub.status === 'active' || sub.status === 'trialing'
			? (priceIdToTier(env, sub.items.data[0]?.price.id ?? '') ?? 'free')
			: 'free';

	// Resolve the user via the stored customer id.
	const userId = await findUserIdByStripeCustomer(env, customerId);
	if (!userId) {
		// Fallback: subscription metadata userId (set at checkout) — needed
		// when checkout.session.completed isn't the event that fired.
		const metaUserId = sub.metadata?.userId;
		if (!metaUserId) return;
		await updateUserProfile(env, metaUserId, {
			stripe_customer_id: customerId,
			stripe_subscription_id: sub.id,
			subscription_status: tier
		});
		return;
	}

	await updateUserProfile(env, userId, {
		subscription_status: tier,
		stripe_customer_id: customerId,
		stripe_subscription_id: sub.status === 'canceled' ? null : sub.id
	});
}
