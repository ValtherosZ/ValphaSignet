-- ============================================
-- TradeHub Database Schema
-- Run this in Supabase SQL Editor
-- ============================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- ENUMS
-- ============================================
CREATE TYPE asset_type AS ENUM ('stock', 'crypto', 'etf', 'forex');
CREATE TYPE alert_metric AS ENUM ('price', 'rsi', 'pe_ratio', 'market_cap', 'dividend_yield', 'change_percent', 'volume', 'macd_signal');
CREATE TYPE alert_operator AS ENUM ('gt', 'lt', 'gte', 'lte', 'eq', 'crosses_above', 'crosses_below');
CREATE TYPE alert_channel AS ENUM ('discord', 'line', 'in_app', 'email');
CREATE TYPE health_status AS ENUM ('healthy', 'warning', 'danger');

-- ============================================
-- 1. ASSETS TABLE
-- ============================================
CREATE TABLE assets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL,
  symbol TEXT NOT NULL,
  name TEXT,
  quantity NUMERIC(18, 4) NOT NULL DEFAULT 0,
  average_cost NUMERIC(18, 4) NOT NULL DEFAULT 0,
  asset_type asset_type NOT NULL DEFAULT 'stock',
  strategy_id TEXT,
  stop_loss NUMERIC(18, 4),
  take_profit NUMERIC(18, 4),
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  
  UNIQUE(user_id, symbol, is_active)
);

CREATE INDEX idx_assets_user_active ON assets(user_id, is_active);
CREATE INDEX idx_assets_user_symbol ON assets(user_id, symbol);

-- ============================================
-- 2. CLOSED TRADES TABLE
-- ============================================
CREATE TABLE closed_trades (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL,
  asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
  symbol TEXT NOT NULL,
  strategy_id TEXT,
  entry_price NUMERIC(18, 4) NOT NULL,
  exit_price NUMERIC(18, 4) NOT NULL,
  quantity NUMERIC(18, 4) NOT NULL,
  pnl NUMERIC(18, 4) NOT NULL,
  pnl_percent NUMERIC(10, 4) NOT NULL,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_closed_trades_user ON closed_trades(user_id, closed_at DESC);
CREATE INDEX idx_closed_trades_strategy ON closed_trades(user_id, strategy_id);

-- ============================================
-- 3. STRATEGIES TABLE
-- ============================================
CREATE TABLE strategies (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT NOT NULL DEFAULT 'bg-blue-500',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_strategies_user ON strategies(user_id);

-- ============================================
-- 4. FUNDAMENTAL DATA TABLE
-- ============================================
CREATE TABLE fundamental_data (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  symbol TEXT NOT NULL,
  price NUMERIC(18, 4),
  pe_ratio NUMERIC(10, 4),
  forward_pe NUMERIC(10, 4),
  peg_ratio NUMERIC(10, 4),
  eps NUMERIC(18, 4),
  market_cap NUMERIC(24, 2),
  dividend_yield NUMERIC(8, 6),
  rsi_14 NUMERIC(10, 4),
  macd_line NUMERIC(18, 4),
  macd_signal NUMERIC(18, 4),
  macd_histogram NUMERIC(18, 4),
  beta NUMERIC(10, 4),
  volatility_30d NUMERIC(10, 6),
  volume BIGINT,
  avg_volume BIGINT,
  fifty_two_week_high NUMERIC(18, 4),
  fifty_two_week_low NUMERIC(18, 4),
  health_score INTEGER CHECK (health_score BETWEEN 0 AND 100),
  health_status health_status,
  sector TEXT,
  industry TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_fundamental_symbol_time ON fundamental_data(symbol, recorded_at DESC);
CREATE INDEX idx_fundamental_recorded ON fundamental_data(recorded_at DESC);

-- ============================================
-- 5. PRICE HISTORY TABLE
-- ============================================
CREATE TABLE price_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  symbol TEXT NOT NULL,
  price NUMERIC(18, 4) NOT NULL,
  open_price NUMERIC(18, 4),
  high_price NUMERIC(18, 4),
  low_price NUMERIC(18, 4),
  volume BIGINT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_price_history_symbol_time ON price_history(symbol, recorded_at DESC);

-- Partition hint: For production with >10M rows, partition by month:
-- CREATE TABLE price_history ... PARTITION BY RANGE (recorded_at);

-- ============================================
-- 6. ALERT RULES TABLE
-- ============================================
CREATE TABLE alert_rules (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL,
  symbol TEXT NOT NULL,
  metric alert_metric NOT NULL,
  operator alert_operator NOT NULL,
  threshold DOUBLE PRECISION NOT NULL,
  channels alert_channel[] NOT NULL DEFAULT '{"in_app"}',
  is_active BOOLEAN NOT NULL DEFAULT true,
  cooldown_minutes INTEGER NOT NULL DEFAULT 60,
  last_triggered_at TIMESTAMPTZ,
  trigger_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_alert_rules_user_active ON alert_rules(user_id, is_active);
CREATE INDEX idx_alert_rules_symbol ON alert_rules(symbol, is_active);

-- ============================================
-- 7. NOTIFICATIONS TABLE (in-app alerts)
-- ============================================
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL,
  alert_rule_id UUID REFERENCES alert_rules(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  metric alert_metric NOT NULL,
  current_value DOUBLE PRECISION,
  threshold_value DOUBLE PRECISION,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user_unread ON notifications(user_id, is_read, created_at DESC);

-- ============================================
-- 8. CASH BALANCE TABLE
-- ============================================
CREATE TABLE wallet_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL UNIQUE,
  cash_balance NUMERIC(18, 4) NOT NULL DEFAULT 50000,
  currency TEXT NOT NULL DEFAULT 'USD',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================
-- HELPER FUNCTIONS
-- ============================================

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_assets_updated BEFORE UPDATE ON assets
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_alert_rules_updated BEFORE UPDATE ON alert_rules
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_wallet_settings_updated BEFORE UPDATE ON wallet_settings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================
-- SEED DATA (for single-user setup — replace user_id with your own later)
-- ============================================

-- Default strategies
INSERT INTO strategies (id, user_id, name, description, color) VALUES
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'Swing Trade', 'Medium-term holds (days to weeks)', 'bg-blue-500'),
  ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'Scalp', 'Quick in-and-out trades', 'bg-orange-500'),
  ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'Value Hold', 'Long-term value investing', 'bg-green-500');

-- Default wallet
INSERT INTO wallet_settings (user_id, cash_balance) VALUES
  ('00000000-0000-0000-0000-000000000000', 50000);
