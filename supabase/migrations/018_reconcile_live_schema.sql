-- 018: Reconcile the hand-managed live schema with the repo's migration intent.
--
-- The production Supabase schema was applied by hand (dashboard SQL editor),
-- not via `supabase db push` — _sqlx_migrations holds a single legacy row and
-- no CLI history exists. Two tables had drifted from migrations 001/008,
-- causing a live bug: email_logs lacked the columns logEmailSent() inserts,
-- so every insert failed silently and the 6h alert-email cooldown
-- (wasEmailedToday) never saw a row — email alerts could re-send unboundedly.
--
-- Idempotent (IF NOT EXISTS / OR REPLACE / DROP-IF-EXISTS-then-CREATE) so it
-- is safe to re-run against any drift state.

-- ---- email_logs: columns from 008 ----------------------------------------
ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS symbol TEXT;
ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS triggered_price NUMERIC(18,4);
ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'sent';
ALTER TABLE email_logs ADD COLUMN IF NOT EXISTS error TEXT;

-- Hot-path indexes from 008: "latest email for this rule/user" cooldown lookups.
CREATE INDEX IF NOT EXISTS idx_email_logs_rule_time
  ON email_logs(alert_rule_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_logs_user_time
  ON email_logs(user_id, sent_at DESC);

-- ---- user_profiles: updated_at + trigger from 001/008 --------------------
CREATE OR REPLACE FUNCTION update_updated_at() RETURNS trigger AS
$$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$ LANGUAGE plpgsql;

ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DROP TRIGGER IF EXISTS trg_user_profiles_updated ON user_profiles;
CREATE TRIGGER trg_user_profiles_updated BEFORE UPDATE ON user_profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- NOTE: the live schema remains hand-managed. Never run `supabase db push`
-- blind — the migration files are documentation of intent, not a ledger.
