-- ⚠️ SUPERSEDED (do NOT re-run): this table was later DROPPED from the live
-- database via the dashboard when quotes moved to the gateway's D1 — the
-- live schema no longer has `cached_quotes` (verified 2026-09-28). File kept
-- as historical documentation per the never-rename/delete applied-migrations
-- rule (AGENTS.md).
CREATE TABLE IF NOT EXISTS cached_quotes (
  symbol TEXT PRIMARY KEY,
  price DOUBLE PRECISION,
  change DOUBLE PRECISION,
  change_percent DOUBLE PRECISION,
  high DOUBLE PRECISION,
  low DOUBLE PRECISION,
  open DOUBLE PRECISION,
  previous_close DOUBLE PRECISION,
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE cached_quotes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow read write for all" ON cached_quotes FOR ALL USING (true) WITH CHECK (true);
