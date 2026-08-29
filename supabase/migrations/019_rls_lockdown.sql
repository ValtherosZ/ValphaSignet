-- 019: RLS lockdown — seal the 4 tables that leaked to the public anon key.
--
-- Audit finding (2026-08-29, anon-key probe of all 16 live tables): the
-- hand-applied schema carried leftover permissive policies from migrations
-- 006/010 (and price_history had RLS disabled outright by 002). Result:
--   - balance_entries  — world-READABLE (all 12 user ledger rows) AND
--                        world-WRITABLE (anon INSERT returned 201; verified
--                        then deleted). CRITICAL.
--   - price_history, cached_news, _sqlx_migrations — world-readable
--     (low sensitivity, but inconsistent with the deny-anon model).
-- Postgres ORs permissive policies, so a leftover "Allow read write for all"
-- (010's name) defeated the v1 "deny" drop that only targeted "Allow all".
--
-- v2 (this file, applied live via the SQL editor) is name-agnostic: it drops
-- EVERY policy on the target tables, then installs a single deny. The app is
-- unaffected — BFF + gateway talk to Supabase only via the service key,
-- which bypasses RLS entirely. Verified post-apply: 16/16 tables blocked
-- for anon reads; anon writes fail with 42501; service-key reads healthy.
--
-- Idempotent: drops-all-then-create survives re-runs.

DO $$
DECLARE t text; p record;
BEGIN
  FOREACH t IN ARRAY ARRAY['balance_entries','price_history','cached_news','_sqlx_migrations'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t LOOP
      EXECUTE format('DROP POLICY %I ON %I;', p.policyname, t);
    END LOOP;
    EXECUTE format(
      'CREATE POLICY "deny public" ON %I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);', t);
  END LOOP;
END $$;
