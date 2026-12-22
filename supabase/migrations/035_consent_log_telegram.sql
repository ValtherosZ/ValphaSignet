-- 035: let consent_log record the Telegram channel.
--
-- 023 created the channel CHECK with email / email_digest / line / terms
-- only. The Telegram toggle (030) has written channel = 'telegram' ever
-- since, and every one of those rows was refused by this constraint — so the
-- PDPA s.19 consent ledger holds no Telegram history. (The insert error was
-- never read either; logConsent now logs it.)
--
-- Existing rows all satisfy the wider list, so nothing is rewritten.
-- Idempotent: safe to run more than once.
--
-- Apply by hand in the Supabase SQL editor — the live schema is hand-managed
-- (never `supabase db push`). Covered by packages/shared/src/consent-log-sql.test.ts.

DO $$
DECLARE
  channel_constraint text;
BEGIN
  -- 023 declared the CHECK inline, so its name was generated. Find it by
  -- definition rather than guessing the name.
  SELECT conname INTO channel_constraint
  FROM pg_constraint
  WHERE conrelid = 'public.consent_log'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%channel%';

  IF channel_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.consent_log DROP CONSTRAINT %I', channel_constraint);
  END IF;
END $$;

ALTER TABLE public.consent_log
  ADD CONSTRAINT consent_log_channel_check
  CHECK (channel IN ('email', 'email_digest', 'line', 'terms', 'telegram'));
