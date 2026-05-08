import { useEffect, useRef, useCallback } from "react"
import { toast } from "sonner"
import type { AlertRule } from "@/lib/db/types"

interface AlertTriggerEvent {
  rule: AlertRule
  currentValue: number
  timestamp: number
}

const CHECK_INTERVAL = 60_000
const ALERT_THROTTLE_MS = 10_000

function evaluateCondition(
  operator: string,
  currentValue: number,
  threshold: number,
  lastEvaluated: number | null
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

function todayKey(ruleId: string): string {
  const d = new Date().toISOString().slice(0, 10)
  return `alert-fired:${ruleId}:${d}`
}

function hasFiredToday(ruleId: string): boolean {
  try {
    return localStorage.getItem(todayKey(ruleId)) !== null
  } catch {
    return false
  }
}

function markFiredToday(ruleId: string) {
  try {
    localStorage.setItem(todayKey(ruleId), Date.now().toString())
  } catch {}
}

export function useAlertEngine() {
  const checkingRef = useRef(false)
  const lastCheckRef = useRef(0)
  const evaluatedCacheRef = useRef<Map<string, number>>(new Map())

  const checkRules = useCallback(async () => {
    if (checkingRef.current) return
    const now = Date.now()
    if (now - lastCheckRef.current < ALERT_THROTTLE_MS) return
    checkingRef.current = true
    lastCheckRef.current = now

    try {
      const rulesRes = await fetch("/api/alert-rules")
      if (!rulesRes.ok) return
      const rules: AlertRule[] = await rulesRes.json()
      const activeRules = rules.filter((r) => r.is_active)
      if (activeRules.length === 0) return

      const symbols = [...new Set(activeRules.map((r) => r.symbol.toUpperCase()))]

      const quotesRes = await fetch(`/api/quotes?symbols=${symbols.join(",")}`)
      if (!quotesRes.ok) return
      const quotes: Record<string, { price: number; [k: string]: any }> = await quotesRes.json()

      const fundamentalsMap = new Map<string, Record<string, any>>()
      try {
        const screenerRes = await fetch(`/api/screener?q=${symbols.join(",")}&limit=${symbols.length}`)
        if (screenerRes.ok) {
          const screenerData = await screenerRes.json()
          for (const r of screenerData.results || []) {
            fundamentalsMap.set(r.symbol.toUpperCase(), r)
          }
        }
      } catch {}

      const triggers: AlertTriggerEvent[] = []

      for (const rule of activeRules) {
        const quote = quotes[rule.symbol.toUpperCase()]
        const fund = fundamentalsMap.get(rule.symbol.toUpperCase())

        let currentValue: number | null = null
        if (rule.metric === "price") {
          currentValue = quote?.price ?? fund?.price ?? null
        } else if (rule.metric === "rsi") {
          currentValue = fund?.rsi ?? null
        } else if (rule.metric === "pe_ratio") {
          currentValue = fund?.pe ?? null
        } else if (rule.metric === "change_percent") {
          currentValue = quote?.changePercent ?? fund?.changePercent ?? null
        } else if (rule.metric === "volume") {
          currentValue = fund?.volume ?? null
        } else if (rule.metric === "market_cap") {
          currentValue = fund?.marketCap ?? null
        } else if (rule.metric === "dividend_yield") {
          currentValue = fund?.divYield ?? null
        } else if (rule.metric === "macd_signal") {
          currentValue = null
        }

        if (currentValue === null) continue

        const lastEvaluated = evaluatedCacheRef.current.get(rule.id) ?? rule.last_evaluated_value
        evaluatedCacheRef.current.set(rule.id, currentValue)

        const triggered = evaluateCondition(
          rule.operator,
          currentValue,
          rule.threshold,
          lastEvaluated
        )

        if (triggered && !isInCooldown(rule) && !hasFiredToday(rule.id)) {
          triggers.push({ rule, currentValue, timestamp: now })
        }
      }

      for (const event of triggers) {
        const { rule, currentValue, timestamp } = event

        const metricLabel = rule.metric === "price" ? "Price" : rule.metric
        const title = `${rule.symbol} ${metricLabel} Alert`
        const operatorSymbol = rule.operator.replace("gt", ">").replace("lt", "<").replace("gte", ">=").replace("lte", "<=").replace("eq", "=").replace("crosses_above", "crossed above").replace("crosses_below", "crossed below")
        const message = `${rule.symbol} ${rule.metric === "price" ? "price" : rule.metric} is now ${currentValue.toFixed(2)} (${operatorSymbol} ${rule.threshold}). Alert rule triggered.`

        toast.warning(title, { description: message, duration: 8000 })

        await fetch("/api/notifications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "price_alert",
            symbol: rule.symbol,
            title,
            message,
            ai_analysis: null,
            severity: "warning",
            action_url: `/stock/${rule.symbol}`,
          }),
        }).catch(() => {})

        await fetch("/api/alert-rules", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: rule.id,
            updates: {
              last_triggered_at: new Date().toISOString(),
              trigger_count: rule.trigger_count + 1,
            },
          }),
        }).catch(() => {})

        markFiredToday(rule.id)
      }
    } catch (err) {
      console.error("[AlertEngine] Error:", err)
    } finally {
      checkingRef.current = false
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(checkRules, 15_000)
    const interval = setInterval(checkRules, CHECK_INTERVAL)
    return () => {
      clearTimeout(timer)
      clearInterval(interval)
    }
  }, [checkRules])
}
