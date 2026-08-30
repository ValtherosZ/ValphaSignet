// @ts-nocheck — supabase-js v2 type inference workaround (same as alert-rules.ts)
import { supabaseAdmin, requireUserId } from "./supabase-client"

/** AI features with a daily quota — keys match TierLimitSet fields in $shared/tiers. */
export type AiFeature = "aiChat" | "aiFinancialAnalysis" | "aiPortfolioAnalysis" | "aiNewsAnalysis"

export interface AiUsageClaim {
  allowed: boolean
  /** Consumed units today. */
  used: number
  /** Remaining units today — null = unlimited (mirrors the tiers.ts wire convention). */
  remaining: number | null
  /** UTC day the claim counts against (quotas reset at 00:00 UTC). */
  day: string
  /** True when the RPC was missing so the claim was not recorded (fail-open). */
  degraded?: boolean
}

/**
 * Atomically claim one unit of a daily AI quota (migration 021).
 *
 * `limit === null` (unlimited tier) short-circuits — nothing is recorded,
 * matching the RPC's own fast path. When the RPC is missing (migration not
 * applied yet) we FAIL OPEN with `degraded: true`: quota enforcement is a
 * monetization guard, not a correctness guard, so an infra gap must never
 * blank out the feature (same philosophy as `structuredInsight`'s fallback).
 */
export async function claimAiUsage(userId: string | undefined, feature: AiFeature, limit: number | null): Promise<AiUsageClaim> {
  const uid = requireUserId(userId)
  const day = new Date().toISOString().slice(0, 10)

  if (limit === null) {
    return { allowed: true, used: 0, remaining: null, day }
  }

  try {
    const { data, error } = await supabaseAdmin.rpc("claim_ai_usage", {
      p_user_id: uid,
      p_feature: feature,
      p_limit: limit,
      p_day: day,
    })
    if (error) throw error
    const r = Array.isArray(data) ? data[0] : data
    return {
      allowed: !!r?.allowed,
      used: Number(r?.used ?? limit),
      remaining: r?.remaining === null ? null : Number(r?.remaining ?? 0),
      day,
    }
  } catch (e) {
    // RPC missing (PGRST202) or transient DB failure — fail open.
    console.error(`[ai-usage] claim failed (fail-open) for ${feature}:`, e instanceof Error ? e.message : e)
    return { allowed: true, used: 0, remaining: Math.max(0, limit - 1), day, degraded: true }
  }
}
