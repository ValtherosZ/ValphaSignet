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
// Derived from the shared single source (packages/shared/src/tiers.ts) so the
// BFF and the gateway can never drift. Shared uses null=unlimited; app-side
// callers expect Infinity — converted here.
import { TIER_LIMITS as SHARED_TIER_LIMITS } from '$shared/tiers';
import type { TierLimitSet, TierStatus } from '$shared/tiers';

const withInfinity = (kind: keyof TierLimitSet) => {
	const toInf = (t: TierStatus) => {
		const v = SHARED_TIER_LIMITS[t][kind];
		return v === null ? Infinity : v;
	};
	return { free: toInf('free'), premium: toInf('premium'), investor: toInf('investor') };
};

export const POSITION_LIMITS = withInfinity('positions');
export const WATCHLIST_LIMITS = withInfinity('watchlist');
export const ALERT_RULE_LIMITS = withInfinity('alertRules');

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
