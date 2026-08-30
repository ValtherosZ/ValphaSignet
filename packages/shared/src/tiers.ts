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
	/** Daily AI quotas (messages / analyses per rolling UTC day). null = unlimited. */
	aiChat: number | null;
	aiFinancialAnalysis: number | null;
	aiPortfolioAnalysis: number | null;
	aiNewsAnalysis: number | null;
}

export const TIER_LIMITS: Record<TierStatus, TierLimitSet> = {
	free: {
		positions: 5,
		watchlist: 3,
		alertRules: 3,
		aiChat: 5,
		aiFinancialAnalysis: 3,
		aiPortfolioAnalysis: 1,
		aiNewsAnalysis: 5
	},
	premium: {
		positions: 10,
		watchlist: 10,
		alertRules: 5,
		aiChat: 20,
		aiFinancialAnalysis: 20,
		aiPortfolioAnalysis: 5,
		aiNewsAnalysis: 30
	},
	investor: {
		positions: null,
		watchlist: null,
		alertRules: null,
		aiChat: null,
		aiFinancialAnalysis: 50,
		aiPortfolioAnalysis: 20,
		aiNewsAnalysis: 100
	}
};

/** Limits for a subscription status (unknown/missing statuses → free). */
export function tierLimits(status: string | null | undefined): TierLimitSet {
	return TIER_LIMITS[(status ?? 'free') as TierStatus] ?? TIER_LIMITS.free;
}

const KIND_NOUN: Record<keyof TierLimitSet, string> = {
	positions: 'positions',
	watchlist: 'watchlist items',
	alertRules: 'alert rules',
	aiChat: 'AI chat messages',
	aiFinancialAnalysis: 'AI financial analyses',
	aiPortfolioAnalysis: 'AI portfolio analyses',
	aiNewsAnalysis: 'AI news analyses'
};

/**
 * The plan-limit 403 message. Kept byte-identical across surfaces — the
 * client's limit handling (`limit-utils`) string-matches on "Upgrade".
 */
export function limitReachedMessage(kind: keyof TierLimitSet, limit: number): string {
	return `Your plan allows up to ${limit} ${KIND_NOUN[kind]}. Upgrade for more.`;
}

/**
 * The daily-quota 429 message for AI features. Unlike `limitReachedMessage`
 * (plan-size 403), this communicates a per-day window that resets, and keeps
 * the "Upgrade" hook the client matches on.
 */
export function aiQuotaReachedMessage(kind: keyof TierLimitSet, limit: number): string {
	return `You've used all ${limit} ${KIND_NOUN[kind]} for today. Upgrade for more — your limit resets tomorrow.`;
}

/** The four live Stripe price ids, one per tier x cadence. */
export interface TierPriceIds {
	premiumMonthly: string;
	premiumYearly: string;
	investorMonthly: string;
	investorYearly: string;
}

/**
 * Map a Stripe price id → tier. Both runtimes pass their env's price ids
 * (Vercel env vars / Worker vars — same names). Returns null for unknown.
 * Billing-critical: this mapping decides which tier a webhook grants.
 */
export function priceIdToTier(
	ids: Partial<TierPriceIds>,
	priceId: string | null | undefined
): TierStatus | null {
	if (!priceId) return null;
	if (priceId === ids.premiumMonthly || priceId === ids.premiumYearly) return 'premium';
	if (priceId === ids.investorMonthly || priceId === ids.investorYearly) return 'investor';
	return null;
}
