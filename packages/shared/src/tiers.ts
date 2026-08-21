/**
 * Single source of truth for subscription tier limits — consumed by BOTH the
 * Vercel BFF (`src/lib/server/subscription.ts`) and the Cloudflare gateway
 * (`gateway/src/lib/tiers.ts`), which previously kept two hand-synced copies
 * of this matrix (the exact drift class INFRA-1 targets: a limit changed on
 * one side silently diverges from the other).
 *
 * Wire format: `null` = unlimited. (The app converts to Infinity locally;
 * JSON can't serialize Infinity.)
 */
export type TierStatus = 'free' | 'premium' | 'investor';

export interface TierLimitSet {
	positions: number | null;
	watchlist: number | null;
	alertRules: number | null;
}

export const TIER_LIMITS: Record<TierStatus, TierLimitSet> = {
	free: { positions: 5, watchlist: 3, alertRules: 3 },
	premium: { positions: 10, watchlist: 10, alertRules: 5 },
	investor: { positions: null, watchlist: null, alertRules: null }
};

/** Limits for a subscription status (unknown/missing statuses → free). */
export function tierLimits(status: string | null | undefined): TierLimitSet {
	return TIER_LIMITS[(status ?? 'free') as TierStatus] ?? TIER_LIMITS.free;
}

const KIND_NOUN: Record<keyof TierLimitSet, string> = {
	positions: 'positions',
	watchlist: 'watchlist items',
	alertRules: 'alert rules'
};

/**
 * The plan-limit 403 message. Kept byte-identical across surfaces — the
 * client's limit handling (`limit-utils`) string-matches on "Upgrade".
 */
export function limitReachedMessage(kind: keyof TierLimitSet, limit: number): string {
	return `Your plan allows up to ${limit} ${KIND_NOUN[kind]}. Upgrade for more.`;
}
