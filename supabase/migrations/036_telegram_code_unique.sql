-- 036: one active Telegram link code per account.
--
-- generateTelegramCode (src/lib/db/notification-preferences.ts) retries a
-- code on unique violation 23505 — but nothing in 030 made the code unique.
-- Two accounts could therefore hold the same pending 6-digit code, and the
-- webhook resolves a code with `getByTelegramCode(...).limit(1)`: the person
-- confirming the code was linked to whichever account came first, so their
-- Telegram received somebody else's alerts.
--
-- LINE already has the same index (027). A plain partial index is correct:
-- the column is cleared at link time, and expired codes are simply
-- overwritten by the next one.
--
-- If the CREATE fails with "could not create unique index", two accounts hold
-- the same UNEXPIRED code right now. Codes live 10 minutes: wait and run it
-- again.
--
-- Apply by hand in the Supabase SQL editor — the live schema is hand-managed
-- (never `supabase db push`). Idempotent. Covered by
-- packages/shared/src/telegram-code-sql.test.ts.

-- Expired codes are dead weight, and a duplicate among them would block the
-- index. Clear them first.
UPDATE user_notification_preferences
   SET telegram_pending_code = NULL, telegram_code_expires = NULL
 WHERE telegram_pending_code IS NOT NULL
   AND telegram_code_expires < now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_notif_pref_telegram_pending_code_uniq
  ON user_notification_preferences(telegram_pending_code)
  WHERE telegram_pending_code IS NOT NULL;
