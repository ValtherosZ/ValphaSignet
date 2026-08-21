/**
 * Subscription tier helpers — 3 tiers: free < premium < investor.
 *
 * The rank comparison (`isAtLeast`) lets feature gates express "premium and
 * above" / "investor only" cleanly. Tier is sourced from
 * `user_profiles.subscription_status`, which the Stripe webhook updates
 * automatically (see `routes/api/stripe/webhook`).
 */
import type { SubscriptionStatus } from "$lib/db/types"
import { priceIdToTier as sharedPriceIdToTier } from "$shared/tiers"
import { env } from '$env/dynamic/private';

export const TIER_RANK: Record<SubscriptionStatus, number> = {
	free: 0,
	premium: 1,
	investor: 2,
}

/** True if `status` is at or above `min` (e.g. isAtLeast(status, "premium")). */
export function isAtLeast(status: SubscriptionStatus | null | undefined, min: SubscriptionStatus): boolean {
	if (!status) return false
	return TIER_RANK[status] >= TIER_RANK[min]
}

/** True only for the exact tier (used for investor-exclusive features). */
export function isTier(status: SubscriptionStatus | null | undefined, tier: SubscriptionStatus): boolean {
	return status === tier
}

/**
 * Map a Stripe price id → subscription tier (delegates to the shared single
 * source; billing-critical — the webhook grants tiers through this).
 */
export function priceIdToTier(priceId: string): SubscriptionStatus | null {
	const t = sharedPriceIdToTier(
		{
			premiumMonthly: env.STRIPE_PRICE_PREMIUM_MONTHLY,
			premiumYearly: env.STRIPE_PRICE_PREMIUM_YEARLY,
			investorMonthly: env.STRIPE_PRICE_INVESTOR_MONTHLY,
			investorYearly: env.STRIPE_PRICE_INVESTOR_YEARLY
		},
		priceId
	);
	return t;
}
