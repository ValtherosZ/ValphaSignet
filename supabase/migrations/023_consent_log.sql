-- 023: consent_log — timestamped proof of notification-channel consent (PDPA s.19).
--
-- Every email/LINE opt-in or opt-out is recorded so the controller can prove
-- when and how consent was given (burden of proof sits with the controller).
-- Retention: 3 years after account deletion (docs/PDPA/retention-schedule.md)
-- — the account-deletion cascade deliberately does NOT touch this table.
--
-- Idempotent; RLS follows the 019 deny-anon model (service key bypasses RLS).

CREATE TABLE IF NOT EXISTS consent_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('email', 'email_digest', 'line', 'terms')),
  action text NOT NULL CHECK (action IN ('grant', 'withdraw')),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS consent_log_user_idx ON consent_log (user_id, recorded_at DESC);

DO $$
DECLARE p record;
BEGIN
  ALTER TABLE consent_log ENABLE ROW LEVEL SECURITY;
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='consent_log' LOOP
    EXECUTE format('DROP POLICY %I ON consent_log;', p.policyname);
  END LOOP;
  EXECUTE format(
    'CREATE POLICY "deny anon consent_log" ON consent_log FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);'
  );
END $$;
