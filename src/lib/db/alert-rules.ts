// @ts-nocheck — supabase-js v2.105 type inference requires index signatures on all Row interfaces; runtime behavior is correct and function return types provide caller safety
import { supabaseAdmin, requireUserId } from "./supabase-client"
import type { AlertRule, Notification, AlertMetric, AlertOperator, AlertChannel } from "./types"

export async function getActiveAlertRules(userId?: string): Promise<AlertRule[]> {
  const { data, error } = await supabaseAdmin
    .from("alert_rules")
    .select("id,user_id,symbol,metric,operator,threshold,channels,cooldown_minutes,is_active,trigger_count,last_triggered_at,last_evaluated_value,created_at")
    .eq("user_id", requireUserId(userId))
    .eq("is_active", true)
  if (error) throw error
  return data || []
}

/**
 * Cron-only: every active rule across ALL users. Uses the service-role client
 * and is NOT user-scoped, so it must only be called from a CRON_SECRET-guarded
 * server handler — never from a user request path.
 */
export async function getAllActiveAlertRulesGlobal(): Promise<AlertRule[]> {
  // Paged past PostgREST's max-rows setting (Supabase default 1000): one
  // unbounded select silently returns only the first page, and rules beyond
  // it were never fetched — so never evaluated. Stable order by primary key.
  const PAGE = 1000
  const all: AlertRule[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabaseAdmin
      .from("alert_rules")
      .select("id,user_id,symbol,metric,operator,threshold,channels,cooldown_minutes,one_shot,is_active,trigger_count,last_triggered_at,last_evaluated_value,created_at")
      .eq("is_active", true)
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) throw error
    const rows = (data || []) as AlertRule[]
    all.push(...rows)
    if (rows.length < PAGE) break
  }
  return all
}

export async function getAllAlertRules(userId?: string): Promise<AlertRule[]> {
  const { data, error } = await supabaseAdmin
    .from("alert_rules")
    .select("id,user_id,symbol,metric,operator,threshold,channels,cooldown_minutes,is_active,trigger_count,last_triggered_at,last_evaluated_value,created_at")
    .eq("user_id", requireUserId(userId))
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
  one_shot?: boolean
}, userId?: string): Promise<AlertRule> {
  const { data, error } = await supabaseAdmin
    .from("alert_rules")
    .insert({
      user_id: requireUserId(userId),
      symbol: rule.symbol.toUpperCase(),
      metric: rule.metric,
      operator: rule.operator,
      threshold: rule.threshold,
      channels: rule.channels || ["in_app"],
      cooldown_minutes: rule.cooldown_minutes || 60,
      one_shot: rule.one_shot === true,
      is_active: true,
      trigger_count: 0,
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function updateAlertRule(id: string, updates: Partial<Pick<AlertRule, "is_active" | "threshold" | "operator" | "channels" | "cooldown_minutes">>, userId?: string) {
  const patch: Record<string, unknown> = { ...updates };
  if (updates.threshold !== undefined || updates.operator !== undefined) {
    patch.last_evaluated_value = null;
  }
  const { data, error } = await supabaseAdmin
    .from("alert_rules")
    .update(patch)
    .eq("id", id)
    .eq("user_id", requireUserId(userId))
    .select()
    .single()
  if (error) throw error
  return data
}

export async function deleteAlertRule(id: string, userId?: string) {
  const { error } = await supabaseAdmin
    .from("alert_rules")
    .delete()
    .eq("id", id)
    .eq("user_id", requireUserId(userId))
  if (error) throw error
}

/**
 * Atomically claim a rule for triggering — sets last_triggered_at only if
 * the cooldown window has elapsed. Returns true if this caller won the
 * claim. Prevents duplicate notifications from overlapping executions.
 */
export async function tryClaimRule(id: string, cooldownMinutes: number, currentTriggerCount: number, userId?: string): Promise<boolean> {
  const cooldownMs = cooldownMinutes * 60_000
  const cutoff = new Date(Date.now() - cooldownMs).toISOString()
  // `is_active` is part of the claim: a rule the user paused (or a one-shot
  // an overlapping tick already retired) between the rules fetch and this
  // claim must not fire.
  const { data, error } = await supabaseAdmin
    .from("alert_rules")
    .update({
      last_triggered_at: new Date().toISOString(),
      trigger_count: currentTriggerCount + 1,
    })
    .eq("id", id)
    .eq("user_id", requireUserId(userId))
    .eq("is_active", true)
    .or(`last_triggered_at.is.null,last_triggered_at.lt.${cutoff}`)
    .select("id")
  if (error) throw error
  return !!(data && data.length > 0)
}

/** One-shot auto-deactivate: flips is_active=false after the single fire. */
export async function deactivateRule(id: string, userId?: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("alert_rules")
    .update({ is_active: false })
    .eq("id", id)
    .eq("user_id", requireUserId(userId))
  if (error) throw error
}

export async function updateEvaluatedValue(id: string, value: number, userId?: string) {  const { error } = await supabaseAdmin
    .from("alert_rules")
    .update({ last_evaluated_value: value })
    .eq("id", id)
    .eq("user_id", requireUserId(userId))
  if (error) throw error
}

export async function getUnreadNotifications(limit = 20, userId?: string): Promise<Notification[]> {
  const { data, error } = await supabaseAdmin
    .from("notifications")
    .select("id,symbol,title,message,metric,current_value,threshold_value,is_read,type,severity,created_at,action_url,alert_rule_id")
    .eq("user_id", requireUserId(userId))
    .eq("is_read", false)
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

export async function getAllNotifications(limit = 50, userId?: string): Promise<Notification[]> {
  const { data, error } = await supabaseAdmin
    .from("notifications")
    .select("id,symbol,title,message,metric,current_value,threshold_value,is_read,type,severity,created_at,action_url,alert_rule_id")
    .eq("user_id", requireUserId(userId))
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

/**
 * Atomically claim today's (UTC) big-move slot per user+symbol pair — the
 * dedupe authority for big moves. One batched upsert into the
 * `big_move_dedupe` ledger (ON CONFLICT DO NOTHING semantics): a pair is
 * claimable exactly once per day, no matter who asks (browser POST, cron,
 * or a race between them). Returns the "userId|SYMBOL" keys THIS call
 * claimed — callers insert notification rows only for those.
 *
 * The ledger (not the notifications table) is the authority: "clear read"
 * deletes notification rows, which used to resurrect same-day big moves on
 * the next re-cross or from a second device. Ledger rows survive deletes.
 */
export async function claimBigMoves(
  pairs: Array<{ userId: string; symbol: string }>
): Promise<Set<string>> {
  // Collapse duplicates (also guards an intra-batch PK clash).
  const unique = new Map<string, { userId: string; symbol: string }>()
  for (const p of pairs) {
    const symbol = p.symbol.toUpperCase()
    unique.set(`${p.userId}|${symbol}`, { userId: p.userId, symbol })
  }
  if (unique.size === 0) return new Set()

  const alertDate = new Date().toISOString().slice(0, 10)
  const { data, error } = await supabaseAdmin
    .from("big_move_dedupe")
    .upsert(
      [...unique.values()].map((p) => ({ user_id: p.userId, symbol: p.symbol, alert_date: alertDate })),
      { onConflict: "user_id,symbol,alert_date", ignoreDuplicates: true }
    )
    .select("user_id,symbol")
  if (error) throw error
  return new Set(
    ((data ?? []) as Array<{ user_id: string; symbol: string }>).map(
      (r) => `${r.user_id}|${r.symbol}`
    )
  )
}

/**
 * Batched variant of createNotification for cron jobs (big-moves,
 * daily-digest): one insert round-trip for N rows instead of N inserts.
 * Throws on error — callers own the 500 mapping.
 */
export async function createNotifications(
  rows: Array<{
    user_id: string
    symbol: string
    title: string
    message: string
    metric: AlertMetric
    current_value?: number
    type?: string
    severity?: string
    action_url?: string | null
  }>
): Promise<void> {
  if (rows.length === 0) return
  const { error } = await supabaseAdmin.from("notifications").insert(
    rows.map((n) => ({
      user_id: n.user_id,
      symbol: n.symbol,
      title: n.title,
      message: n.message,
      metric: n.metric,
      current_value: n.current_value ?? null,
      is_read: false,
      type: n.type || "smart",
      severity: n.severity || "info",
      action_url: n.action_url ?? null,
    }))
  )
  if (error) throw error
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
  const { data, error } = await supabaseAdmin
    .from("notifications")
    .insert({
      user_id: requireUserId(userId),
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
  const { data, error } = await supabaseAdmin
    .from("notifications")
    .insert({
      user_id: requireUserId(userId),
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

export async function markNotificationRead(id: string, userId?: string) {
  const { error } = await supabaseAdmin
    .from("notifications")
    .update({ is_read: true })
    .eq("id", id)
    .eq("user_id", requireUserId(userId))
  if (error) throw error
}

export async function markAllNotificationsRead(userId?: string) {
  const { error } = await supabaseAdmin
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", requireUserId(userId))
    .eq("is_read", false)
  if (error) throw error
}

/** User-scoped single-notification delete (hover-dismiss). */
export async function deleteNotification(id: string, userId?: string) {
  const { error } = await supabaseAdmin
    .from("notifications")
    .delete()
    .eq("id", id)
    .eq("user_id", requireUserId(userId))
  if (error) throw error
}

/** Bulk delete of everything already read (Clear read button). */
export async function deleteReadNotifications(userId?: string) {
  const { error } = await supabaseAdmin
    .from("notifications")
    .delete()
    .eq("user_id", requireUserId(userId))
    .eq("is_read", true)
  if (error) throw error
}
