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
	/** Concurrent alert rules (total ceiling). null = unlimited. */
	alertRules: number | null;
	/** Per-channel rule ceilings (free tier: at most 1 LINE rule). null = no per-channel cap (paid tiers use the total). */
	lineAlertRules: number | null;
	emailAlertRules: number | null;
	telegramAlertRules: number | null;
	/** Daily alert emails per rule (rolling UTC day). LINE/in-app are not capped by this. */
	alertEmailsPerDay: number;
	/** Daily LINE pushes per rule (rolling UTC day), counted via the line_logs ledger. */
	lineAlertsPerDay: number;
	/** Daily Telegram sends per rule (rolling UTC day), counted via the telegram_logs ledger. Sends are free — the cap is spam control. */
	telegramAlertsPerDay: number;
	/** Daily AI quotas (messages / analyses per rolling UTC day). null = unlimited. */
	aiChat: number | null;
	aiFinancialAnalysis: number | null;
	aiPortfolioAnalysis: number | null;
	aiNewsAnalysis: number | null;
	/** Lifetime AI spend budget in THB (cost accrues only on paid models). null = unlimited. */
	aiBudgetThb: number | null;
}

export const TIER_LIMITS: Record<TierStatus, TierLimitSet> = {
	free: {
		positions: 5,
		watchlist: 3,
		alertRules: 3,
		lineAlertRules: 1,
		emailAlertRules: 3,
		telegramAlertRules: 1,
		aiChat: 5,
		aiFinancialAnalysis: 3,
		aiPortfolioAnalysis: 1,
		aiNewsAnalysis: 5,
		aiBudgetThb: 50,
		alertEmailsPerDay: 1,
		lineAlertsPerDay: 1,
		telegramAlertsPerDay: 1
	},
	premium: {
		positions: 10,
		watchlist: 10,
		alertRules: 5,
		lineAlertRules: null,
		emailAlertRules: null,
		telegramAlertRules: null,
		aiChat: 20,
		aiFinancialAnalysis: 20,
		aiPortfolioAnalysis: 5,
		aiNewsAnalysis: 30,
		aiBudgetThb: 200,
		alertEmailsPerDay: 5,
		lineAlertsPerDay: 5,
		telegramAlertsPerDay: 5
	},
	investor: {
		positions: null,
		watchlist: null,
		alertRules: 10,
		lineAlertRules: null,
		emailAlertRules: null,
		telegramAlertRules: null,
		aiChat: null,
		aiFinancialAnalysis: 50,
		aiPortfolioAnalysis: 20,
		aiNewsAnalysis: 100,
		aiBudgetThb: null,
		alertEmailsPerDay: 10,
		lineAlertsPerDay: 10,
		telegramAlertsPerDay: 10
	}
};

/** THB→USD conversion for the AI spend budget (hardcoded by decision — a live FX feed is overkill; update here when needed). */
export const THB_PER_USD = 35;

/** Short-window burst throttle for AI chat, requests per rolling minute (flat across tiers for now). */
export const AI_RATE_PER_MIN = 10;

/** USD↔THB helpers for the spend ledger (cost_usd stored, budget displayed in THB). */
export function usdToThb(usd: number): number {
	return usd * THB_PER_USD;
}
export function thbToUsd(thb: number): number {
	return thb / THB_PER_USD;
}

/** Limits for a subscription status (unknown/missing statuses → free). */
export function tierLimits(status: string | null | undefined): TierLimitSet {
	return TIER_LIMITS[(status ?? 'free') as TierStatus] ?? TIER_LIMITS.free;
}

const KIND_NOUN: Record<keyof TierLimitSet, string> = {
	positions: 'positions',
	watchlist: 'watchlist items',
	alertRules: 'alert rules',
	lineAlertRules: 'LINE alert rules',
	emailAlertRules: 'email alert rules',
	telegramAlertRules: 'Telegram alert rules',
	aiChat: 'AI chat messages',
	aiFinancialAnalysis: 'AI financial analyses',
	aiPortfolioAnalysis: 'AI portfolio analyses',
	aiNewsAnalysis: 'AI news analyses',
	aiBudgetThb: 'THB of AI credit',
	// Not surfaced via limitReachedMessage (enforced silently in the alert
	// email pipelines, not a client plan-limit 403) — noun kept for type
	// completeness if that ever changes.
	alertEmailsPerDay: 'alert emails per day',
	lineAlertsPerDay: 'LINE alerts per day',
	telegramAlertsPerDay: 'Telegram alerts per day'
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

/**
 * The budget-exhausted 402 message — lifetime spend, NO reset promise.
 * The client renders its own localized card; this carries the numbers.
 */
export function aiBudgetReachedMessage(spentThb: number, budgetThb: number): string {
	return `You've used ฿${spentThb.toFixed(2)} of your ฿${budgetThb.toFixed(2)} AI credit. Upgrade for more.`;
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
