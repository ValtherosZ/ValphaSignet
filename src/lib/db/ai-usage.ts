// @ts-nocheck — supabase-js v2 type inference workaround (same as alert-rules.ts)
import { supabaseAdmin, requireUserId } from "./supabase-client"
import * as Sentry from "@sentry/sveltekit"

/**
 * Reported, not only logged. Every caller below fails open on purpose, so a
 * broken quota claim means users are served with no quota at all and nothing
 * says so. Sentry groups repeats, and the message names the path.
 */
function report(message: string, e: unknown): void {
  const detail = e instanceof Error ? e.message : String(e)
  console.error(`${message} ${detail}`)
  Sentry.captureMessage(`${message} ${detail}`, "warning")
}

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
    report(`[ai-usage] claim failed (fail-open) for ${feature}:`, e)
    return { allowed: true, used: 0, remaining: Math.max(0, limit - 1), day, degraded: true }
  }
}

export interface AiBudgetStatus {
  /** Lifetime spend in USD across all AI features. */
  costUsd: number
  exceeded: boolean
  /** true when the tier has no budget (unlimited). */
  unlimited: boolean
  degraded?: boolean
}

/**
 * Lifetime spend status for a user across ALL AI features, compared against
 * the tier budget (already converted to USD by the caller via thbToUsd).
 * NULL budget = unlimited fast path. Fails OPEN (infra gaps must never blank
 * out the feature — same philosophy as claimAiUsage).
 */
export async function getBudgetStatus(userId: string | undefined, budgetUsd: number | null): Promise<AiBudgetStatus> {
  const uid = requireUserId(userId)
  if (budgetUsd === null) {
    return { costUsd: 0, exceeded: false, unlimited: true }
  }
  try {
    const { data, error } = await supabaseAdmin.rpc("ai_budget_status", {
      p_user_id: uid,
      p_budget_usd: budgetUsd,
    })
    if (error) throw error
    const r = Array.isArray(data) ? data[0] : data
    return {
      costUsd: Number(r?.costUsd ?? 0),
      exceeded: !!r?.exceeded,
      unlimited: false,
    }
  } catch (e) {
    report(`[ai-usage] budget check failed (fail-open):`, e)
    return { costUsd: 0, exceeded: false, unlimited: false, degraded: true }
  }
}

/**
 * Record one completed AI request into the lifetime ledger (migration 022).
 * Fire-and-forget by contract: callers MUST NOT await failure paths — a
 * ledger hiccup must never break the feature. (Await it when the stream is
 * already wrapping up; it's a single upsert.)
 */
export async function recordAiUsage(
  userId: string | undefined,
  feature: AiFeature,
  promptTokens: number,
  completionTokens: number,
  costUsd = 0
): Promise<void> {
  const uid = requireUserId(userId)
  try {
    const { error } = await supabaseAdmin.rpc("record_ai_usage", {
      p_user_id: uid,
      p_feature: feature,
      p_prompt_tokens: Math.max(0, Math.round(promptTokens)),
      p_completion_tokens: Math.max(0, Math.round(completionTokens)),
      p_cost_usd: costUsd,
    })
    if (error) throw error
  } catch (e) {
    report(`[ai-usage] record failed (ledger gap) for ${feature}:`, e)
  }
}

export interface AiRateClaim {
  allowed: boolean
  /** Seconds until the current window resets (0 when allowed). */
  retryAfterSec: number
  degraded?: boolean
}

/**
 * Short-window burst throttle (migration 022 claim_rate). Fails OPEN —
 * this is a spam guard, not a monetization guard.
 */
export async function claimRate(
  userId: string | undefined,
  feature: AiFeature,
  limit: number | null,
  windowSeconds = 60
): Promise<AiRateClaim> {
  const uid = requireUserId(userId)
  if (limit === null) {
    return { allowed: true, retryAfterSec: 0 }
  }
  try {
    const { data, error } = await supabaseAdmin.rpc("claim_rate", {
      p_user_id: uid,
      p_feature: feature,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    })
    if (error) throw error
    const r = Array.isArray(data) ? data[0] : data
    if (!r?.allowed) {
      return { allowed: false, retryAfterSec: Math.max(1, Number(r?.retryAfterSec ?? windowSeconds)) }
    }
    return { allowed: true, retryAfterSec: 0 }
  } catch (e) {
    report(`[ai-usage] rate claim failed (fail-open):`, e)
    return { allowed: true, retryAfterSec: 0, degraded: true }
  }
}
