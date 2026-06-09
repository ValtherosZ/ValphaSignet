-- ============================================
-- Migration 008: Subscriptions + email rate-limit log
-- Auth model: Clerk (user_id is TEXT). No auth.users to extend.
-- Security model matches 007: deny anon; server uses service_role.
-- No Stripe yet — premium is set manually in the DB for now.
-- ============================================

CREATE TYPE subscription_status AS ENUM ('free', 'premium');

-- "users" equivalent. We do NOT extend auth.users (Clerk owns identity).
-- Keyed by the Clerk user id; synced from Clerk. No payment columns yet.
CREATE TABLE user_profiles (
  user_id              TEXT PRIMARY KEY,                 -- Clerk id, e.g. user_3DO9...
  email                TEXT,                             -- cached from Clerk for batch sends
  subscription_status  subscription_status NOT NULL DEFAULT 'free',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_user_profiles_premium
  ON user_profiles(subscription_status) WHERE subscription_status = 'premium';

-- Email send log — the source of truth for the 6h cooldown.
-- Distinct from alert_rules.cooldown_minutes (which gates the in-app trigger);
-- this gates the *email channel* specifically so we never spam.
CREATE TABLE email_logs (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         TEXT NOT NULL,
  alert_rule_id   UUID REFERENCES alert_rules(id) ON DELETE CASCADE,
  symbol          TEXT NOT NULL,
  triggered_price NUMERIC(18, 4),
  status          TEXT NOT NULL DEFAULT 'sent',          -- 'sent' | 'failed' | 'queued'
  error           TEXT,
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The hot path: "latest email for this rule" — powers the cooldown check.
CREATE INDEX idx_email_logs_rule_time ON email_logs(alert_rule_id, sent_at DESC);
CREATE INDEX idx_email_logs_user_time ON email_logs(user_id, sent_at DESC);

CREATE TRIGGER trg_user_profiles_updated BEFORE UPDATE ON user_profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();   -- reuses helper from 001

-- ---- RLS: match the 007 deny-anon model (server uses service_role) ----
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_logs    ENABLE ROW LEVEL SECURITY;

CREATE POLICY "deny_anon" ON user_profiles FOR ALL USING (false) WITH CHECK (false);
CREATE POLICY "deny_anon" ON email_logs    FOR ALL USING (false) WITH CHECK (false);

-- ---- Manual premium for testing (no Stripe) ----
-- Mark a user premium by upserting their profile, e.g.:
-- INSERT INTO user_profiles (user_id, email, subscription_status)
-- VALUES ('user_YOUR_CLERK_ID', 'you@example.com', 'premium')
-- ON CONFLICT (user_id) DO UPDATE
--   SET subscription_status = 'premium', email = EXCLUDED.email;
