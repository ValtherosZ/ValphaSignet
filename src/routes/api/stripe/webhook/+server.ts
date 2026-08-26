import type { RequestHandler } from '@sveltejs/kit';
import type { Stripe } from 'stripe';
import { getStripe } from '@/lib/server/stripe';
import { priceIdToTier } from '@/lib/server/subscription';
import { supabaseAdmin } from '@/lib/db/supabase-client';
import { env } from '$env/dynamic/private';

// Cast through any once: supabase-js v2 infers `never` for tables without full
// Row index signatures (same reason db/* files use @ts-nocheck).
const profiles = (): any => (supabaseAdmin as any).from('user_profiles');

/**
 * `POST /api/stripe/webhook` — subscription lifecycle → subscription_status.
 *
 * No Clerk auth (Stripe signs the body). Verifies the signature with
 * STRIPE_WEBHOOK_SECRET, then drives `user_profiles.subscription_status`:
 *   - checkout.session.completed → record customer + subscription ids
 *   - customer.subscription.updated / invoice.paid → if status 'active',
 *       set tier from the subscription's price; else (past_due/unpaid/canceled)
 *       fall back to 'free'
 *   - customer.subscription.deleted → 'free' + clear subscription id
 *
 * The user is resolved via stripe_customer_id (stored at checkout), which is
 * stable across subscriptions and indexed.
 */
export const POST: RequestHandler = async (event) => {
	const secret = env.STRIPE_WEBHOOK_SECRET;
	if (!secret) return Response.json({ error: 'webhook secret not configured' }, { status: 500 });

	const rawBody = await event.request.text();
	const sig = event.request.headers.get('stripe-signature') || '';

	let received: Stripe.Event;
	try {
		received = await getStripe().webhooks.constructEventAsync(rawBody, sig, secret);
	} catch (e: any) {
		console.error('[stripe/webhook] signature verification failed:', e?.message || e);
		return Response.json({ error: 'Invalid signature' }, { status: 400 });
	}

	try {
		switch (received.type) {
			case 'checkout.session.completed': {
				const cs = received.data.object as Stripe.Checkout.Session;
				const userId = cs.client_reference_id || cs.metadata?.userId;
				// typeof guards: the SDK types these as string | object | null
				// (object when expanded) — String(obj) would store "[object Object]".
				const customerId =
					typeof cs.customer === 'string' ? cs.customer : cs.customer?.id ?? null;
				const subId =
					typeof cs.subscription === 'string' ? cs.subscription : cs.subscription?.id ?? null;
				if (userId && customerId) {
					await setUser(userId, {
						stripe_customer_id: customerId,
						...(subId ? { stripe_subscription_id: subId } : {}),
					});
					// Belt-and-suspenders: flip the tier NOW by re-retrieving the
					// subscription instead of waiting for subscription.updated /
					// invoice.paid — a narrow webhook event list would otherwise
					// leave a paying user on 'free' until the next lifecycle event.
					if (subId) {
						const sub = await getStripe()
							.subscriptions.retrieve(subId)
							.catch(() => null);
						if (sub) await syncSubscription(sub);
					}
				}
				break;
			}

			case 'customer.subscription.created':
			case 'customer.subscription.updated':
			case 'customer.subscription.deleted': {
				const sub = received.data.object as Stripe.Subscription;
				await syncSubscription(sub);
				break;
			}

			// invoice.paid fires on every successful recurring charge too; treat
			// it as a "make sure access is current" signal.
			case 'invoice.paid':
			case 'invoice.payment_succeeded': {
				const inv = received.data.object as Stripe.Invoice;
				const subId = (inv as any).subscription as string | null;
				if (subId) {
					const sub = await getStripe().subscriptions.retrieve(subId).catch(() => null);
					if (sub) await syncSubscription(sub);
				}
				break;
			}

			default:
				break;
		}
	} catch (e: any) {
		console.error('[stripe/webhook] handler error:', received.type, e?.message || e);
		// Storage failure → 500 so Stripe retries with backoff; that retry
		// schedule is the recovery path for a dropped tier update. Benign logic
		// errors stay 200 so Stripe doesn't hammer a permanent failure.
		if (e instanceof ProfileSyncError) {
			return Response.json({ error: 'transient storage failure' }, { status: 500 });
		}
	}

	return Response.json({ received: true });
};

/** Apply a subscription's state to the linked user's profile. */
async function syncSubscription(sub: Stripe.Subscription): Promise<void> {
	const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
	if (!customerId) return;

	const status = sub.status;
	const tier = status === 'active' || status === 'trialing' ? tierFromSubscription(sub) : 'free';

	// Resolve the user via the stored customer id.
	const { data: row, error: rowError } = await profiles()
		.select('user_id')
		.eq('stripe_customer_id', customerId)
		.maybeSingle();
	if (rowError) throw new ProfileSyncError(rowError.message);
	if (!row?.user_id) {
			// Fallback: use subscription metadata userId (set at checkout via
			// subscription_data.metadata) — needed when checkout.session.completed
			// event isn't subscribed (only invoice.paid fires).
			const metaUserId = sub.metadata?.userId;
			if (!metaUserId) return;
			await setUser(metaUserId, {
				stripe_customer_id: customerId,
				stripe_subscription_id: status === 'canceled' ? null : sub.id,
				subscription_status: tier,
			});
			return;
		}

	await setUser(row.user_id, {
		subscription_status: tier,
		stripe_customer_id: customerId,
		stripe_subscription_id: status === 'canceled' ? null : sub.id,
	});
}

/** Determine the tier from a subscription's first item price. */
function tierFromSubscription(sub: Stripe.Subscription): 'premium' | 'investor' | 'free' {
	const item = sub.items.data[0];
	const priceId = typeof item?.price === 'string' ? item.price : item?.price?.id;
	if (!priceId) return 'free';
	return priceIdToTier(priceId) ?? 'free';
}

/** Patch a user_profiles row. Throws on storage failure (webhook → 500 → Stripe retries). */
class ProfileSyncError extends Error {}

async function setUser(userId: string, patch: Record<string, unknown>): Promise<void> {
	const { error } = await profiles().update(patch).eq('user_id', userId);
	if (error) throw new ProfileSyncError(error.message);
}
