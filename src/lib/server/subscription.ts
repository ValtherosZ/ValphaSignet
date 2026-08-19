/**
 * Subscription tier helpers — 3 tiers: free < premium < investor.
 *
 * The rank comparison (`isAtLeast`) lets feature gates express "premium and
 * above" / "investor only" cleanly. Tier is sourced from
 * `user_profiles.subscription_status`, which the Stripe webhook updates
 * automatically (see `routes/api/stripe/webhook`).
 */
import type { SubscriptionStatus } from "$lib/db/types"
import { env } from '$env/dynamic/private';

export const TIER_RANK: Record<SubscriptionStatus, number> = {
	free: 0,
	premium: 1,
	investor: 2,
}

// ---- Tier numeric limits ----
export const POSITION_LIMITS = { free: 5, premium: 10, investor: Infinity } as const;
export const WATCHLIST_LIMITS = { free: 3, premium: 10, investor: Infinity } as const;
export const ALERT_RULE_LIMITS = { free: 3, premium: 5, investor: Infinity } as const;

/** Resolve a per-tier numeric limit for the user's status. */
export function tierLimit(
	status: SubscriptionStatus | null | undefined,
	limits: { free: number; premium: number; investor: number }
): number {
	if (!status) return limits.free;
	return limits[status];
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
 * Map a Stripe price id → subscription tier. The price ids come from env
 * (one per plan × cadence). Returns null for an unknown / unmapped price.
 */
export function priceIdToTier(priceId: string): SubscriptionStatus | null {
	if (!priceId) return null
	const premium = [env.STRIPE_PRICE_PREMIUM_MONTHLY, env.STRIPE_PRICE_PREMIUM_YEARLY].filter(Boolean);
	const investor = [env.STRIPE_PRICE_INVESTOR_MONTHLY, env.STRIPE_PRICE_INVESTOR_YEARLY].filter(Boolean);
	if (premium.includes(priceId)) return "premium"
	if (investor.includes(priceId)) return "investor"
	return null
}
