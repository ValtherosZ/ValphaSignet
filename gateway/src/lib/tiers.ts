/**
 * Tier matrix shared by the gateway's read + write paths — mirrors
 * `src/lib/server/subscription.ts` (POSITION/WATCHLIST/ALERT_RULE_LIMITS).
 * Investor is unlimited; on the wire Infinity serializes as null, and
 * clients treat null as "no limit".
 */
export interface TierLimitSet {
	positions: number | null;
	watchlist: number | null;
	alertRules: number | null;
}

export const TIER_LIMITS: Record<string, TierLimitSet> = {
	free: { positions: 5, watchlist: 3, alertRules: 3 },
	premium: { positions: 10, watchlist: 10, alertRules: 5 },
	investor: { positions: null, watchlist: null, alertRules: null }
};

/** Limits for a subscription status (unknown statuses → free). */
export function tierLimits(status: string): TierLimitSet {
	return TIER_LIMITS[status] ?? TIER_LIMITS.free;
}
