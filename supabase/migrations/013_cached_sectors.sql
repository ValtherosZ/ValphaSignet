-- ============================================
-- Migration 013: Cached Sector Performance
-- Pre-computed sector aggregates refreshed by cron.
-- The BFF reads from here instead of hitting TradingView live.
-- ============================================

CREATE TABLE cached_sectors (
  id          INTEGER PRIMARY KEY DEFAULT 1,
  data        JSONB NOT NULL DEFAULT '[]',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO cached_sectors (id, data) VALUES (1, '[]');

ALTER TABLE cached_sectors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "deny_anon_cached_sectors" ON cached_sectors
  FOR ALL USING (false) WITH CHECK (false);
