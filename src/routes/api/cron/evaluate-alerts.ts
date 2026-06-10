import { createFileRoute } from "@tanstack/react-router"
import type { AlertRule } from "@/lib/db/types"

// Mirrors the auth pattern in /api/cron/warm — Vercel Cron sends
// `Authorization: Bearer <CRON_SECRET>` automatically when the env var is set.
const CRON_SECRET = process.env.CRON_SECRET || "vAlphaSignetCronWarmUpSecretKey2026"

// Internal calls must hit the PUBLIC production alias. The per-deployment
// VERCEL_URL sits behind Deployment Protection (returns 401), so default to the
// public domain and allow an override via env.
const BASE_URL =
  process.env.ALERT_CRON_BASE_URL ||
  process.env.PUBLIC_SITE_URL ||
  "https://valphasignet.vercel.app"

function unauthorized() {
  return Response.json({ error: "unauthorized" }, { status: 401 })
}

function evaluateCondition(
  operator: string,
  currentValue: number,
  threshold: number,
  lastEvaluated: number | null,
): boolean {
  switch (operator) {
    case "gt":
      return currentValue > threshold
    case "lt":
      return currentValue < threshold
    case "gte":
      return currentValue >= threshold
    case "lte":
      return currentValue <= threshold
    case "eq":
      return Math.abs(currentValue - threshold) < 0.01
    case "crosses_above":
      if (lastEvaluated === null) return false
      return lastEvaluated <= threshold && currentValue > threshold
    case "crosses_below":
      if (lastEvaluated === null) return false
      return lastEvaluated >= threshold && currentValue < threshold
    default:
      return false
  }
}

function isInCooldown(rule: AlertRule): boolean {
  if (!rule.last_triggered_at) return false
  const cooldownMs = rule.cooldown_minutes * 60_000
  return Date.now() - new Date(rule.last_triggered_at).getTime() < cooldownMs
}

function operatorLabel(op: string): string {
  return (
    {
      gt: ">",
      lt: "<",
      gte: ">=",
      lte: "<=",
      eq: "=",
      crosses_above: "crossed above",
      crosses_below: "crossed below",
    } as Record<string, string>
  )[op] || op
}

async function fetchQuotes(symbols: string[]): Promise<Record<string, any>> {
  if (symbols.length === 0) return {}
  try {
    const res = await fetch(`${BASE_URL}/api/quotes?symbols=${symbols.join(",")}`, {
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return {}
    return await res.json()
  } catch {
    return {}
  }
}

async function fetchFundamentals(symbols: string[]): Promise<Map<string, any>> {
  const map = new Map<string, any>()
  if (symbols.length === 0) return map
  try {
    const res = await fetch(
      `${BASE_URL}/api/screener?q=${symbols.join(",")}&limit=${symbols.length}`,
      { signal: AbortSignal.timeout(10_000) },
    )
    if (res.ok) {
      const data = await res.json()
      for (const r of data.results || []) map.set(r.symbol.toUpperCase(), r)
    }
  } catch {}
  return map
}

/** Resolve the metric's current value from quote + fundamentals, or null if unavailable. */
function resolveValue(rule: AlertRule, quote: any, fund: any): number | null {
  switch (rule.metric) {
    case "price":
      return quote?.price ?? fund?.price ?? null
    case "change_percent":
      return quote?.changePercent ?? fund?.changePercent ?? null
    case "rsi":
      return fund?.rsi ?? null
    case "pe_ratio":
      return fund?.pe ?? null
    case "volume":
      return fund?.volume ?? null
    case "market_cap":
      return fund?.marketCap ?? null
    case "dividend_yield":
      return fund?.divYield ?? null
    case "macd_signal":
      // Screener does not expose MACD. Until a MACD source is wired up, these
      // rules can't be evaluated — surfaced in the response so it's not silent.
      return null
    default:
      return null
  }
}

export const Route = createFileRoute("/api/cron/evaluate-alerts")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!CRON_SECRET) return unauthorized()
        const auth = request.headers.get("authorization") || ""
        if (auth !== `Bearer ${CRON_SECRET}`) return unauthorized()

        // Secret-gated test hook: `?testEmailTo=you@example.com` sends one sample
        // email so delivery can be verified without waiting for a real trigger.
        const testEmailTo = new URL(request.url).searchParams.get("testEmailTo")
        if (testEmailTo) {
          const { sendAlertEmail, isEmailConfigured } = await import("@/lib/email")
          if (!isEmailConfigured()) {
            return Response.json({ ok: false, error: "RESEND_API_KEY not set" }, { status: 503 })
          }
          const r = await sendAlertEmail({
            to: testEmailTo,
            symbol: "AAPL",
            title: "AAPL Price Alert (test)",
            message: "This is a test alert from ValphaSignet. If you received this, email delivery is working.",
            severity: "info",
            actionPath: "/stock/AAPL",
          })
          return Response.json({ ok: !!r.ok, result: r })
        }

        const start = Date.now()
        const {
          getAllActiveAlertRulesGlobal,
          createNotification,
          markRuleTriggered,
          updateEvaluatedValue,
        } = await import("@/lib/db/alert-rules")
        const { getUserEmail } = await import("@/lib/clerk-user")
        const { sendAlertEmail, isEmailConfigured } = await import("@/lib/email")

        // Resolve each user's email at most once per run.
        const emailCache = new Map<string, string | null>()
        async function emailFor(userId: string): Promise<string | null> {
          if (emailCache.has(userId)) return emailCache.get(userId)!
          const e = await getUserEmail(userId)
          emailCache.set(userId, e)
          return e
        }

        try {
          const rules = await getAllActiveAlertRulesGlobal()
          if (rules.length === 0) {
            return Response.json({ ok: true, rules: 0, triggered: 0, ms: Date.now() - start })
          }

          const symbols = [...new Set(rules.map((r) => r.symbol.toUpperCase()))]
          const [quotes, fundamentals] = await Promise.all([
            fetchQuotes(symbols),
            fetchFundamentals(symbols),
          ])

          let triggeredCount = 0
          let emailsSent = 0
          let emailsSkippedChannel = 0
          let unresolved = 0
          let skippedMacd = 0

          for (const rule of rules) {
            const sym = rule.symbol.toUpperCase()
            const quote = quotes[sym]
            const fund = fundamentals.get(sym)

            const currentValue = resolveValue(rule, quote, fund)
            if (currentValue === null) {
              if (rule.metric === "macd_signal") skippedMacd++
              else unresolved++
              continue
            }

            const lastEvaluated = rule.last_evaluated_value
            const triggered = evaluateCondition(
              rule.operator,
              currentValue,
              rule.threshold,
              lastEvaluated,
            )

            // Persist the value every run so crossing detection survives restarts
            // (fixes the client engine bug where last_evaluated_value was never written).
            await updateEvaluatedValue(rule.id, currentValue, rule.user_id).catch(() => {})

            if (!triggered || isInCooldown(rule)) continue

            const metricLabel = rule.metric === "price" ? "price" : rule.metric
            const title = `${rule.symbol} ${rule.metric === "price" ? "Price" : rule.metric} Alert`
            const message = `${rule.symbol} ${metricLabel} is now ${currentValue.toFixed(2)} (${operatorLabel(rule.operator)} ${rule.threshold}).`

            try {
              await createNotification(
                {
                  alert_rule_id: rule.id,
                  symbol: rule.symbol,
                  title,
                  message,
                  metric: rule.metric,
                  current_value: currentValue,
                  threshold_value: rule.threshold,
                  type: "price_alert",
                  severity: "warning",
                  action_url: `/stock/${rule.symbol}`,
                },
                rule.user_id,
              )
              await markRuleTriggered(rule.id, rule.trigger_count, rule.user_id)
              triggeredCount++

              // Email delivery — only when the rule opted into the email channel
              // and RESEND_API_KEY is configured. Sends to the user's Clerk email.
              if (rule.channels.includes("email")) {
                if (isEmailConfigured()) {
                  const to = await emailFor(rule.user_id)
                  if (to) {
                    const r = await sendAlertEmail({
                      to,
                      symbol: rule.symbol,
                      title,
                      message,
                      severity: "warning",
                      actionPath: `/stock/${rule.symbol}`,
                      companyName: fund?.name,
                      sector: fund?.sector,
                      price: quote?.price ?? fund?.price,
                      changePercent: quote?.changePercent ?? fund?.changePercent,
                    })
                    if (r.ok) emailsSent++
                  }
                }
              } else {
                emailsSkippedChannel++
              }
            } catch (e: any) {
              console.error(`[cron/evaluate-alerts] rule ${rule.id} failed:`, e?.message || e)
            }
          }

          const ms = Date.now() - start
          console.log(
            `[cron/evaluate-alerts] rules: ${rules.length} | symbols: ${symbols.length} | triggered: ${triggeredCount} | emails: ${emailsSent} | email-skipped(channel): ${emailsSkippedChannel} | unresolved: ${unresolved} | macd-skipped: ${skippedMacd} | ${ms}ms`,
          )
          return Response.json({
            ok: true,
            rules: rules.length,
            symbols: symbols.length,
            triggered: triggeredCount,
            emailsSent,
            emailsSkippedChannel,
            unresolved,
            skippedMacd,
            ms,
          })
        } catch (e: any) {
          console.error("[cron/evaluate-alerts] error:", e?.message || e)
          return Response.json({ ok: false, error: e?.message || "unknown" }, { status: 500 })
        }
      },
    },
  },
})
