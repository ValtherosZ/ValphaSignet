export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type AssetType = "stock" | "crypto" | "etf" | "forex"
export type AlertMetric = "price" | "rsi" | "pe_ratio" | "market_cap" | "dividend_yield" | "change_percent" | "volume" | "macd_signal"
export type AlertOperator = "gt" | "lt" | "gte" | "lte" | "eq" | "crosses_above" | "crosses_below"
export type AlertChannel = "discord" | "line" | "in_app" | "email"
export type HealthStatus = "healthy" | "warning" | "danger"

export interface Asset {
  id: string
  user_id: string
  symbol: string
  name: string | null
  quantity: number
  average_cost: number
  asset_type: AssetType
  strategy_id: string | null
  stop_loss: number | null
  take_profit: number | null
  is_active: boolean
  notes: string | null
  created_at: string
  updated_at: string
}

export interface ClosedTrade {
  id: string
  user_id: string
  asset_id: string | null
  symbol: string
  strategy_id: string | null
  entry_price: number
  exit_price: number
  quantity: number
  pnl: number
  pnl_percent: number
  closed_at: string
}

export interface Strategy {
  id: string
  user_id: string
  name: string
  description: string | null
  color: string
  created_at: string
}

export interface FundamentalData {
  id: string
  symbol: string
  price: number | null
  pe_ratio: number | null
  forward_pe: number | null
  peg_ratio: number | null
  eps: number | null
  market_cap: number | null
  dividend_yield: number | null
  rsi_14: number | null
  macd_line: number | null
  macd_signal: number | null
  macd_histogram: number | null
  beta: number | null
  volatility_30d: number | null
  volume: number | null
  avg_volume: number | null
  fifty_two_week_high: number | null
  fifty_two_week_low: number | null
  health_score: number | null
  health_status: HealthStatus | null
  sector: string | null
  industry: string | null
  recorded_at: string
}

export interface PriceHistory {
  id: string
  symbol: string
  price: number
  open_price: number | null
  high_price: number | null
  low_price: number | null
  volume: number | null
  recorded_at: string
}

export interface AlertRule {
  id: string
  user_id: string
  symbol: string
  metric: AlertMetric
  operator: AlertOperator
  threshold: number
  channels: AlertChannel[]
  is_active: boolean
  cooldown_minutes: number
  last_triggered_at: string | null
  last_evaluated_value: number | null
  trigger_count: number
  created_at: string
  updated_at: string
}

export interface Notification {
  id: string
  user_id: string
  alert_rule_id: string | null
  symbol: string
  title: string
  message: string
  metric: AlertMetric
  current_value: number | null
  threshold_value: number | null
  is_read: boolean
  type: string
  severity: string
  action_url: string | null
  created_at: string
  /** Mock-parity extras (migration 017) — optional until the migration lands. */
  condition?: string | null
  delta_value?: number | null
  delta_percent?: number | null
  channels?: string[] | null
  insight?: string | null
}

export interface WatchlistRow {
  id: string
  user_id: string
  symbol: string
  name: string | null
  notes: string | null
  sort_order: number
  added_at: string
}

export interface WalletSettings {
  id: string
  user_id: string
  cash_balance: number
  currency: string
  updated_at: string
}

export interface HealthScoreBreakdown {
  total: number
  volatility: { score: number; weight: number; label: string }
  valuation: { score: number; weight: number; label: string }
  momentum: { score: number; weight: number; label: string }
  status: HealthStatus
}

export interface BalanceEntry {
  id: string
  user_id: string
  date: string
  balance: number
  type: "deposit" | "withdrawal" | "trade_pnl" | "manual" | "adjustment"
  amount: number | null
  note: string | null
  created_at: string
}

export type SubscriptionStatus = "free" | "premium" | "investor"

export interface UserProfile {
  user_id: string
  email: string | null
  subscription_status: SubscriptionStatus
  /** Stripe customer id (stable across subscriptions); null for free/never-paid. */
  stripe_customer_id: string | null
  /** Active Stripe subscription id; null when no active subscription. */
  stripe_subscription_id: string | null
  created_at: string
  updated_at: string
}

export interface EmailLog {
  id: string
  user_id: string
  alert_rule_id: string | null
  symbol: string
  triggered_price: number | null
  status: string
  error: string | null
  sent_at: string
}

export interface UserNotificationPreferences {
  user_id: string
  line_enabled: boolean
  email_enabled: boolean
  email_digest_enabled: boolean
  line_user_id: string | null
  line_linked_at: string | null
  pending_link_code: string | null
  pending_link_expires: string | null
  created_at: string
  updated_at: string
}

export interface Database {
  __InternalSupabase: {
    PostgrestVersion: "12"
  }
  public: {
    Tables: {
      assets: { Row: Asset; Insert: Omit<Asset, "id" | "created_at" | "updated_at">; Update: Partial<Omit<Asset, "id" | "created_at">>; Relationships: [] }
      watchlist: { Row: WatchlistRow; Insert: Omit<WatchlistRow, "id" | "added_at">; Update: Partial<Omit<WatchlistRow, "id">>; Relationships: [] }
      closed_trades: { Row: ClosedTrade; Insert: Omit<ClosedTrade, "id" | "closed_at">; Update: Partial<Omit<ClosedTrade, "id">>; Relationships: [] }
      strategies: { Row: Strategy; Insert: Omit<Strategy, "id" | "created_at">; Update: Partial<Omit<Strategy, "id" | "created_at">>; Relationships: [] }
      fundamental_data: { Row: FundamentalData; Insert: Omit<FundamentalData, "id" | "recorded_at">; Update: Partial<Omit<FundamentalData, "id" | "recorded_at">>; Relationships: [] }
      price_history: { Row: PriceHistory; Insert: Omit<PriceHistory, "id" | "recorded_at">; Update: Partial<Omit<PriceHistory, "id" | "recorded_at">>; Relationships: [] }
      alert_rules: { Row: AlertRule; Insert: Omit<AlertRule, "id" | "created_at" | "updated_at" | "trigger_count">; Update: Partial<Omit<AlertRule, "id" | "created_at">>; Relationships: [] }
      notifications: { Row: Notification; Insert: Omit<Notification, "id" | "created_at">; Update: Partial<Omit<Notification, "id" | "created_at">>; Relationships: [] }
      wallet_settings: { Row: WalletSettings; Insert: Omit<WalletSettings, "id" | "updated_at">; Update: Partial<Omit<WalletSettings, "id" | "updated_at">>; Relationships: [] }
      balance_entries: { Row: BalanceEntry; Insert: Omit<BalanceEntry, "id" | "created_at">; Update: Partial<Omit<BalanceEntry, "id" | "created_at">>; Relationships: [] }
      user_profiles: { Row: UserProfile; Insert: Omit<UserProfile, "created_at" | "updated_at">; Update: Partial<Omit<UserProfile, "user_id">>; Relationships: [] }
      email_logs: { Row: EmailLog; Insert: Omit<EmailLog, "id" | "sent_at">; Update: Partial<Omit<EmailLog, "id">>; Relationships: [] }
      user_notification_preferences: { Row: UserNotificationPreferences; Insert: Omit<UserNotificationPreferences, "created_at" | "updated_at">; Update: Partial<Omit<UserNotificationPreferences, "user_id" | "created_at">>; Relationships: [] }
    }
    Views: { [key: string]: { Row: Record<string, unknown>; Relationships: [] } }
    Functions: { [key: string]: { Args: Record<string, unknown>; Returns: unknown } }
    Enums: { asset_type: AssetType; alert_metric: AlertMetric; alert_operator: AlertOperator; alert_channel: AlertChannel; health_status: HealthStatus; subscription_status: SubscriptionStatus }
    CompositeTypes: { [key: string]: Record<string, unknown> }
  }
}
