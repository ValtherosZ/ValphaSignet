-- 028: LINE push ledger — per-rule daily cap counting for tiered LINE alerts.
-- Mirrors email_logs (008): one row per successful LINE push; the alert
-- pipelines count today's rows per (user, rule) against
-- TIER_LIMITS.lineAlertsPerDay (free 1 / premium 5 / investor 10).
--
-- Apply via the Supabase SQL editor (live schema is hand-managed), then
-- keep this file as the documentation of intent.
CREATE TABLE IF NOT EXISTS line_logs (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        text        NOT NULL,
  alert_rule_id  uuid,
  symbol         text        NOT NULL DEFAULT '',
  sent_at        timestamptz NOT NULL DEFAULT now()
);

-- Daily-cap counting path (user + rule + newest-first).
CREATE INDEX IF NOT EXISTS line_logs_user_rule_sent_idx
  ON line_logs (user_id, alert_rule_id, sent_at DESC);

-- Service-role only (cron/Worker writes; no client access).
ALTER TABLE line_logs ENABLE ROW LEVEL SECURITY;
