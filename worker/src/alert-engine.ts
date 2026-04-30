import { supabase, DEFAULT_USER_ID } from "./db.js"
import { fetchFinnhubPrices, fetchFinnhubCompany, fetchFinnhubFinancials } from "./fetchers/finnhub.js"
import { fetchRSI, fetchMACD } from "./fetchers/alpha-vantage.js"
import { calculateHealthScore } from "./health-score.js"

interface AlertRule {
  id: string
  user_id: string
  symbol: string
  metric: string
  operator: string
  threshold: number
  channels: string[]
  is_active: boolean
  cooldown_minutes: number
  last_triggered_at: string | null
  trigger_count: number
}

export async function loadActiveRules(): Promise<AlertRule[]> {
  const { data, error } = await supabase
    .from("alert_rules")
    .select("*")
    .eq("user_id", DEFAULT_USER_ID)
    .eq("is_active", true)
  if (error) {
    console.error("Failed to load alert rules:", error.message)
    return []
  }
  return data || []
}

function evaluateRule(rule: AlertRule, value: number): boolean {
  switch (rule.operator) {
    case "gt": return value > rule.threshold
    case "lt": return value < rule.threshold
    case "gte": return value >= rule.threshold
    case "lte": return value <= rule.threshold
    case "eq": return Math.abs(value - rule.threshold) < 0.001
    default: return false
  }
}

async function isCoolingDown(rule: AlertRule): Promise<boolean> {
  if (!rule.last_triggered_at) return false
  const last = new Date(rule.last_triggered_at).getTime()
  const cooldownMs = rule.cooldown_minutes * 60 * 1000
  return Date.now() - last < cooldownMs
}

export async function checkAlerts(
  prices: Map<string, number>,
  fundamentals: Map<string, Record<string, any>>
) {
  const rules = await loadActiveRules()
  if (rules.length === 0) return

  for (const rule of rules) {
    let value: number | undefined

    switch (rule.metric) {
      case "price":
        value = prices.get(rule.symbol)
        break
      case "rsi":
        value = fundamentals.get(rule.symbol)?.rsi_14
        break
      case "pe_ratio":
        value = fundamentals.get(rule.symbol)?.pe_ratio
        break
      case "market_cap":
        value = fundamentals.get(rule.symbol)?.market_cap
        break
      case "dividend_yield":
        value = fundamentals.get(rule.symbol)?.dividend_yield
        break
      case "change_percent": {
        const price = prices.get(rule.symbol)
        const entryPrice = fundamentals.get(rule.symbol)?.price
        if (price && entryPrice) {
          value = ((price - entryPrice) / entryPrice) * 100
        }
        break
      }
      case "macd_signal":
        value = fundamentals.get(rule.symbol)?.macd_histogram
        break
    }

    if (value === undefined || value === null) continue

    const triggered = evaluateRule(rule, value)
    if (!triggered) continue

    const coolingDown = await isCoolingDown(rule)
    if (coolingDown) continue

    console.log(`ALERT: ${rule.symbol} ${rule.metric} ${rule.operator} ${rule.threshold} (current: ${value})`)

    const metricLabel = rule.metric.replace(/_/g, " ").toUpperCase()
    const { error } = await supabase.from("notifications").insert({
      user_id: DEFAULT_USER_ID,
      alert_rule_id: rule.id,
      symbol: rule.symbol,
      title: `${rule.symbol} Alert: ${metricLabel}`,
      message: `${rule.symbol} ${rule.metric} is ${value.toFixed(2)}, ${rule.operator} threshold of ${rule.threshold}`,
      metric: rule.metric,
      current_value: value,
      threshold_value: rule.threshold,
      is_read: false,
    })
    if (error) {
      console.error("Failed to create notification:", error.message)
    }

    await supabase
      .from("alert_rules")
      .update({
        last_triggered_at: new Date().toISOString(),
        trigger_count: rule.trigger_count + 1,
      })
      .eq("id", rule.id)

    for (const channel of rule.channels) {
      if (channel === "discord") {
        const webhookUrl = process.env.DISCORD_WEBHOOK_URL
        if (webhookUrl) {
          await fetch(webhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              content: `**${rule.symbol} Alert**\n${rule.metric} is **${value.toFixed(2)}** (${rule.operator} ${rule.threshold})`,
            }),
          }).catch(() => {})
        }
      }
      if (channel === "line") {
        const lineToken = process.env.LINE_NOTIFY_TOKEN
        if (lineToken) {
          await fetch("https://notify-api.line.me/api/notify", {
            method: "POST",
            headers: { "Authorization": `Bearer ${lineToken}`, "Content-Type": "application/x-www-form-urlencoded" },
            body: `message=${encodeURIComponent(`${rule.symbol} Alert: ${rule.metric} is ${value.toFixed(2)} (${rule.operator} ${rule.threshold})`)}`,
          }).catch(() => {})
        }
      }
    }
  }
}
