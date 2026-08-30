-- 020: Drop the dead Supabase `warm_runs` table.
--
-- Re-audit finding (2026-08-29): every code reference to `warm_runs` lives in
-- gateway/src (db.ts INSERT, env.ts type, schedule.ts, warm.ts) and targets
-- the Worker's **D1** `warm_runs` table — a different database. Nothing in
-- the Supabase schema's code surface reads or writes this table and it holds
-- zero rows. It only existed because migration 001 mirrored the gateway's
-- cache tables into Supabase back when quotes were cached there.
--
-- Applied live via the SQL editor; this file mirrors it. Idempotent.

DROP TABLE IF EXISTS warm_runs;
