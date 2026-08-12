/**
 * Stripe server client (lazy singleton).
 *
 * The secret key is read lazily so dev (no key set) doesn't crash at module
 * load. All Stripe calls go through `getStripe()`; callers that can't proceed
 * without Stripe (checkout/portal) throw a clear error if unconfigured.
 */
import Stripe from "stripe"

let client: Stripe | null = null

export function isStripeConfigured(): boolean {
	return !!process.env.STRIPE_SECRET_KEY
}

export function getStripe(): Stripe {
	if (!client) {
		const key = process.env.STRIPE_SECRET_KEY
		if (!key) throw new Error("STRIPE_SECRET_KEY not configured")
		// appInfo helps identify the integration in the Stripe dashboard.
		client = new Stripe(key, {
			apiVersion: "2024-06-20" as Stripe.LatestApiVersion,
			appInfo: { name: "ValphaSignet", version: "1.0.0" },
		})
	}
	return client
}

/** Per-plan × cadence price ids (set in env). Used by checkout + the webhook. */
export const PRICE_IDS = {
	premiumMonthly: () => process.env.STRIPE_PRICE_PREMIUM_MONTHLY ?? "",
	premiumYearly: () => process.env.STRIPE_PRICE_PREMIUM_YEARLY ?? "",
	investorMonthly: () => process.env.STRIPE_PRICE_INVESTOR_MONTHLY ?? "",
	investorYearly: () => process.env.STRIPE_PRICE_INVESTOR_YEARLY ?? "",
}
