/**
 * Tier limits for the gateway — a thin re-export of the shared single source
 * (`packages/shared/src/tiers.ts`) so every gateway route (watchlist,
 * alert-rules, assets, subscription) reads the same matrix the BFF does.
 * Previously a hand-synced copy of `src/lib/server/subscription.ts`.
 *
 * Wire format: null = unlimited (Infinity does not serialize).
 */
export type { TierLimitSet } from '../../../packages/shared/src/tiers';
export { TIER_LIMITS, tierLimits, limitReachedMessage } from '../../../packages/shared/src/tiers';
