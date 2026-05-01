-- ============================================
-- Migration 003: Watchlist + Trade Journal
-- ============================================

CREATE TABLE watchlist (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL,
  symbol TEXT NOT NULL,
  name TEXT,
  notes TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_watchlist_user ON watchlist(user_id, sort_order);
CREATE UNIQUE INDEX idx_watchlist_user_symbol ON watchlist(user_id, symbol);

CREATE TABLE trade_journal (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL,
  closed_trade_id UUID REFERENCES closed_trades(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  notes TEXT,
  tags TEXT[] DEFAULT '{}',
  emotion TEXT CHECK (emotion IN ('confident', 'anxious', 'fomo', 'greedy', 'panicked', 'neutral', 'patient', 'impulsive')),
  lesson_learned TEXT,
  rating INTEGER CHECK (rating BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_journal_user ON trade_journal(user_id, created_at DESC);
CREATE INDEX idx_journal_trade ON trade_journal(closed_trade_id);
CREATE INDEX idx_journal_symbol ON trade_journal(user_id, symbol);

ALTER TABLE closed_trades ADD COLUMN IF NOT EXISTS screenshot_url TEXT;
