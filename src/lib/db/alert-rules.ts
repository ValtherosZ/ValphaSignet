import { supabase, getUserId } from "./supabase-client"
import type { AlertRule, Notification, AlertMetric, AlertOperator, AlertChannel } from "./types"

export async function getActiveAlertRules(userId?: string): Promise<AlertRule[]> {
  const { data, error } = await supabase
    .from("alert_rules")
    .select("*")
    .eq("user_id", getUserId(userId))
    .eq("is_active", true)
  if (error) throw error
  return data || []
}

export async function getAllAlertRules(userId?: string): Promise<AlertRule[]> {
  const { data, error } = await supabase
    .from("alert_rules")
    .select("*")
    .eq("user_id", getUserId(userId))
    .order("created_at", { ascending: false })
  if (error) throw error
  return data || []
}

export async function createAlertRule(rule: {
  symbol: string
  metric: AlertMetric
  operator: AlertOperator
  threshold: number
  channels?: AlertChannel[]
  cooldown_minutes?: number
}, userId?: string): Promise<AlertRule> {
  const { data, error } = await supabase
    .from("alert_rules")
    .insert({
      user_id: getUserId(userId),
      symbol: rule.symbol.toUpperCase(),
      metric: rule.metric,
      operator: rule.operator,
      threshold: rule.threshold,
      channels: rule.channels || ["in_app"],
      cooldown_minutes: rule.cooldown_minutes || 60,
      is_active: true,
      trigger_count: 0,
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function updateAlertRule(id: string, updates: Partial<Pick<AlertRule, "is_active" | "threshold" | "operator" | "channels" | "cooldown_minutes">>) {
  const { data, error } = await supabase.from("alert_rules").update(updates).eq("id", id).select().single()
  if (error) throw error
  return data
}

export async function deleteAlertRule(id: string) {
  const { error } = await supabase.from("alert_rules").delete().eq("id", id)
  if (error) throw error
}

export async function markRuleTriggered(id: string, currentTriggerCount: number) {
  const { error } = await supabase
    .from("alert_rules")
    .update({
      last_triggered_at: new Date().toISOString(),
      trigger_count: currentTriggerCount + 1,
    })
    .eq("id", id)
  if (error) throw error
}

export async function updateEvaluatedValue(id: string, value: number) {
  const { error } = await supabase
    .from("alert_rules")
    .update({ last_evaluated_value: value })
    .eq("id", id)
  if (error) throw error
}

export async function getUnreadNotifications(limit = 20, userId?: string): Promise<Notification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", getUserId(userId))
    .eq("is_read", false)
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

export async function getAllNotifications(limit = 50, userId?: string): Promise<Notification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", getUserId(userId))
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

export async function createNotification(n: {
  alert_rule_id?: string
  symbol: string
  title: string
  message: string
  metric: AlertMetric
  current_value?: number
  threshold_value?: number
  type?: string
  severity?: string
  action_url?: string | null
}, userId?: string): Promise<Notification> {
  const { data, error } = await supabase
    .from("notifications")
    .insert({
      user_id: getUserId(userId),
      alert_rule_id: n.alert_rule_id || null,
      symbol: n.symbol,
      title: n.title,
      message: n.message,
      metric: n.metric,
      current_value: n.current_value ?? null,
      threshold_value: n.threshold_value ?? null,
      is_read: false,
      type: n.type || "smart",
      severity: n.severity || "info",
      action_url: n.action_url ?? null,
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function insertSmartNotification(n: {
  type: string
  symbol: string
  title: string
  message: string
  aiAnalysis: string | null
  severity: string
  action_url?: string | null
}, userId?: string): Promise<Notification> {
  const metricMap: Record<string, AlertMetric> = {
    stop_loss_warning: "price",
    take_profit_target: "price",
    rsi_oversold: "rsi",
    rsi_overbought: "rsi",
    concentration_risk: "price",
    smart: "price",
  }
  const { data, error } = await supabase
    .from("notifications")
    .insert({
      user_id: getUserId(userId),
      alert_rule_id: null,
      symbol: n.symbol,
      title: n.title,
      message: n.aiAnalysis || n.message,
      metric: metricMap[n.type] || "price",
      current_value: null,
      threshold_value: null,
      is_read: false,
      type: "smart_alert",
      severity: n.severity || "info",
      action_url: n.action_url ?? null,
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function markNotificationRead(id: string) {
  const { error } = await supabase.from("notifications").update({ is_read: true }).eq("id", id)
  if (error) throw error
}

export async function markAllNotificationsRead(userId?: string) {
  const { error } = await supabase.from("notifications").update({ is_read: true }).eq("user_id", getUserId(userId)).eq("is_read", false)
  if (error) throw error
}
