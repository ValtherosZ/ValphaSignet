/**
 * Stop billing before an account is erased. Wiping a user's rows and their
 * Clerk account while the subscription stays live leaves a customer paying
 * for an account they can no longer sign into, with no id left to cancel by.
 *
 * So this is a hard gate: erasure may continue only when the subscription was
 * cancelled here, was already gone, or never existed.
 *
 * Pure (the Stripe client is injected) so the gate is unit-tested in
 * erasure-billing.test.ts.
 */

export type BillingGate =
	| { ok: true; cancelled: boolean }
	| { ok: false; status: 502 | 503; message: string };

/** The slice of the Stripe client this needs. */
export interface SubscriptionCanceller {
	subscriptions: { cancel(id: string): Promise<unknown> };
}

const STOPPED = 'The subscription could not be cancelled, so nothing was deleted.';

export async function cancelBeforeErasure(
	subscriptionId: string,
	stripe: SubscriptionCanceller | null,
	log: (message: string, err?: unknown) => void
): Promise<BillingGate> {
	// Stripe unconfigured: the subscription cannot be stopped from here.
	if (!stripe) {
		log('stripe not configured; refusing to erase a billed account');
		return { ok: false, status: 503, message: `${STOPPED} Please contact support.` };
	}

	try {
		await stripe.subscriptions.cancel(subscriptionId);
		return { ok: true, cancelled: true };
	} catch (e) {
		// A subscription Stripe no longer knows about has nothing left to
		// bill — treat it as cancelled. Anything else is a hard stop.
		if ((e as { code?: string } | null)?.code === 'resource_missing') {
			return { ok: true, cancelled: true };
		}
		log('stripe cancel failed:', e);
		return { ok: false, status: 502, message: `${STOPPED} Please try again or contact support.` };
	}
}
