-- 030: Telegram Bot alert channel — mirrors LINE (011/027/028).
--
-- Telegram Bot API is 100% free (no templates, no approval queue, no
-- per-message billing) — the free replacement for WhatsApp (reverted, #220).
--
-- Linking: 1-tap deep link. Settings opens t.me/<bot>?start=<CODE>, the
-- webhook receives /start with the code and links chat_id atomically
-- (same guarded-redemption model as linkLineAccount).
--
-- Apply via the Supabase SQL editor (live schema is hand-managed), then keep
-- this file as the documentation of intent.

-- 1) New channel value on the alert_rules.channels enum.
--    NOTE: ADD VALUE cannot run inside a transaction block — run standalone.
ALTER TYPE alert_channel ADD VALUE IF NOT EXISTS 'telegram';

-- 2) Preference columns (linking state mirrors LINE 011/027).
ALTER TABLE user_notification_preferences
  ADD COLUMN IF NOT EXISTS telegram_enabled      BOOLEAN     NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS telegram_chat_id      TEXT,                 -- Telegram chat id (numeric string), set at link time
  ADD COLUMN IF NOT EXISTS telegram_linked_at    TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS telegram_pending_code TEXT,                 -- 6-digit code for the t.me deep link
  ADD COLUMN IF NOT EXISTS telegram_code_expires TIMESTAMPTZ;          -- code expiry (~10 min)

-- One Telegram chat ↔ one app account (mirrors the line_user_id index in 011;
-- chat_id is only written at successful link time, so a plain partial index
-- is correct — backstop for concurrent links → 23505 → chat_in_use).
CREATE UNIQUE INDEX IF NOT EXISTS idx_notif_pref_telegram_chat_id
  ON user_notification_preferences(telegram_chat_id)
  WHERE telegram_chat_id IS NOT NULL;

-- 3) Delivery ledger — per-rule daily cap counting (mirror line_logs 028).
--    Telegram sends are free; the cap exists for spam control + parity with
--    the other channels (free 1 / premium 5 / investor 10 per rule per day).
CREATE TABLE IF NOT EXISTS telegram_logs (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        text        NOT NULL,
  alert_rule_id  uuid,
  symbol         text        NOT NULL DEFAULT '',
  sent_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS telegram_logs_user_rule_sent_idx
  ON telegram_logs (user_id, alert_rule_id, sent_at DESC);

-- Service-role only (cron/Worker writes; no client access).
ALTER TABLE telegram_logs ENABLE ROW LEVEL SECURITY;
