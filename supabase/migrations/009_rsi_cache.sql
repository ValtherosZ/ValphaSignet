-- ============================================
-- Migration 009: RSI cache (user-scoped, isolated)
-- ⚠️ SUPERSEDED (do NOT re-run): `rsi_cache` was later DROPPED from the live
-- database via the dashboard when the Go RSI microservice was retired — the
-- live schema no longer has this table (verified 2026-09-28). File kept as
-- historical documentation (AGENTS.md never-delete rule).
-- Non-destructive: creates a NEW table only. No existing tables/columns are modified.
-- Used by the standalone Go RSI microservice (go-services/rsi-service).
-- Server writes via the `postgres` / service_role connection (bypasses RLS),
-- mirroring the existing pattern from migration 007 (anon denied).
-- ============================================

CREATE TABLE IF NOT EXISTS rsi_cache (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     TEXT        NOT NULL,                 -- Clerk user id (text, per migration 005)
  symbol      TEXT        NOT NULL,
  period      INTEGER     NOT NULL DEFAULT 14 CHECK (period BETWEEN 2 AND 100),
  value       NUMERIC(10,4) NOT NULL,               -- latest RSI value (0..100)
  signal      TEXT        NOT NULL CHECK (signal IN ('overbought', 'oversold', 'neutral')),
  series      JSONB       NOT NULL DEFAULT '[]'::jsonb,  -- [{ "date","close","rsi" }]
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, symbol, period)
);

CREATE INDEX IF NOT EXISTS idx_rsi_cache_user_symbol
  ON rsi_cache (user_id, symbol, period);

-- Same RLS posture as migration 007: deny anon access entirely.
ALTER TABLE rsi_cache ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "deny_anon" ON rsi_cache;
CREATE POLICY "deny_anon" ON rsi_cache FOR ALL USING (false) WITH CHECK (false);
