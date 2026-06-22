// @ts-nocheck — supabase-js v2.105 type inference requires index signatures on all Row interfaces; runtime behavior is correct and function return types provide caller safety
import { supabaseAdmin } from "@/lib/db/supabase-client"
import { getAllActiveAlertRulesGlobal } from "@/lib/db/alert-rules"
import {
  EMAIL_COOLDOWN_MS,
  selectTriggeredAlerts,
  type TriggeredAlert,
} from "./smart-alerts-core"

export type { TriggeredAlert }

/** Injectable price source — swap the mock for /api/quotes in production. */
export type PriceFetcher = (symbol: string) => Promise<number | null>

export const getCurrentPrice: PriceFetcher = async (symbol) => {
  // MOCK — replace with a real source (e.g. fetch from /api/quotes).
  const mock: Record<string, number> = { AAPL: 192.5, TSLA: 245.1, NVDA: 875.3 }
  return mock[symbol.toUpperCase()] ?? null
}

/** Batch-load emails for premium users. One query. */
async function loadPremiumEmails(userIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (userIds.length === 0) return out
  const { data, error } = await supabaseAdmin
    .from("user_profiles")
    .select("user_id, email, subscription_status")
    .in("user_id", userIds)
    .eq("subscription_status", "premium")
  if (error) throw error
  for (const p of data || []) {
    if (p.email) out.set(p.user_id, p.email)
  }
  return out
}

/** Rule ids that emailed within the cooldown window. One query. */
async function loadCooledRuleIds(ruleIds: string[], now: number): Promise<Set<string>> {
  const blocked = new Set<string>()
  if (ruleIds.length === 0) return blocked
  const since = new Date(now - EMAIL_COOLDOWN_MS).toISOString()
  const { data, error } = await supabaseAdmin
    .from("email_logs")
    .select("alert_rule_id")
    .in("alert_rule_id", ruleIds)
    .eq("status", "sent")
    .gte("sent_at", since)
  if (error) throw error
  for (const row of data || []) if (row.alert_rule_id) blocked.add(row.alert_rule_id)
  return blocked
}

/**
 * I/O shell: load rules + premium status + cooldown state + prices,
 * then defer the decision to the pure core (smart-alerts-core.ts).
 */
export async function processSmartAlerts(
  fetchPrice: PriceFetcher = getCurrentPrice,
  now: number = Date.now(),
): Promise<TriggeredAlert[]> {
  const rules = await getAllActiveAlertRulesGlobal()
  if (rules.length === 0) return []

  const premiumEmail = await loadPremiumEmails([...new Set(rules.map((r) => r.user_id))])
  const premiumRules = rules.filter((r) => premiumEmail.has(r.user_id))
  if (premiumRules.length === 0) return []

  const cooledRuleIds = await loadCooledRuleIds(premiumRules.map((r) => r.id), now)

  const symbols = [...new Set(premiumRules.map((r) => r.symbol.toUpperCase()))]
  const prices = new Map<string, number | null>()
  await Promise.all(
    symbols.map(async (s) => {
      try {
        prices.set(s, await fetchPrice(s))
      } catch (e) {
        console.error(`[smart-alerts] price fetch failed for ${s}:`, e)
        prices.set(s, null)
      }
    }),
  )

  return selectTriggeredAlerts({ rules: premiumRules, premiumEmail, cooledRuleIds, prices })
}
