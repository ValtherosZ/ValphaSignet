-- 029: WhatsApp (Meta Cloud API) alert channel — mirrors LINE (011/027/028).
--
-- Linking model is "flow B" (no webhook): the user enters their phone number
-- in Settings, receives a 6-digit code via the `verification_code` template,
-- and confirms in-app. Alert pushes go out on the approved `price_alert`
-- UTILITY template (business-initiated messages require a template outside
-- the 24h reply window).
--
-- Apply via the Supabase SQL editor (live schema is hand-managed), then keep
-- this file as the documentation of intent.

-- 1) New channel value on the alert_rules.channels enum.
--    NOTE: ALTER TYPE ... ADD VALUE cannot run inside a transaction block —
--    run this statement standalone first, before the rest.
ALTER TYPE alert_channel ADD VALUE IF NOT EXISTS 'whatsapp';

-- 2) Preference columns (flow B: phone + code verification).
--    pending code columns mirror pending_link_code/pending_link_expires.
ALTER TABLE user_notification_preferences
  ADD COLUMN IF NOT EXISTS whatsapp_enabled      BOOLEAN     NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS whatsapp_phone        TEXT,                 -- E.164, set when a code request is sent
  ADD COLUMN IF NOT EXISTS whatsapp_linked_at    TIMESTAMPTZ,          -- set after code verification
  ADD COLUMN IF NOT EXISTS whatsapp_pending_code TEXT,                 -- 6-digit code for phone verification
  ADD COLUMN IF NOT EXISTS whatsapp_code_expires TIMESTAMPTZ;          -- code expiry (~10 min)

-- One WhatsApp number ↔ one app account (mirrors the line_user_id partial
-- unique index in 011). Scoped to VERIFIED phones only (whatsapp_linked_at
-- set): a pending code request must not block the phone's real owner from
-- requesting their own code. Hard backstop for concurrent links → 23505.
CREATE UNIQUE INDEX IF NOT EXISTS idx_notif_pref_whatsapp_phone
  ON user_notification_preferences(whatsapp_phone)
  WHERE whatsapp_phone IS NOT NULL AND whatsapp_linked_at IS NOT NULL;

-- 3) Delivery ledger — per-rule daily cap counting for tiered WhatsApp
--    alerts. Mirrors email_logs (008) / line_logs (028): one row per
--    successful push; the alert pipelines count today's rows per
--    (user, rule) against TIER_LIMITS.whatsappAlertsPerDay
--    (free 1 / premium 5 / investor 10).
CREATE TABLE IF NOT EXISTS whatsapp_logs (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        text        NOT NULL,
  alert_rule_id  uuid,
  symbol         text        NOT NULL DEFAULT '',
  sent_at        timestamptz NOT NULL DEFAULT now()
);

-- Daily-cap counting path (user + rule + newest-first).
CREATE INDEX IF NOT EXISTS whatsapp_logs_user_rule_sent_idx
  ON whatsapp_logs (user_id, alert_rule_id, sent_at DESC);

-- Service-role only (cron/Worker writes; no client access).
ALTER TABLE whatsapp_logs ENABLE ROW LEVEL SECURITY;
