-- cached_quotes: L2 persistent cache for top-of-book quotes.
--
-- Port of supabase/migrations/003_cached_quotes.sql. In production this
-- table is created by the SvelteKit project's Supabase migration pipeline;
-- this file exists so a fresh Postgres instance (local dev, new Supabase
-- project, standalone engine deploy) can be brought up with one command:
--
--     sqlx migrate run --database-url "$DATABASE_URL" --source engine/migrations
--
-- The engine connects via DATABASE_URL using a service-role credential
-- that bypasses RLS, so we intentionally do NOT replicate Supabase's RLS
-- policies here. RLS is a concern of the SvelteKit client-side Supabase
-- SDK; the engine's pool is server-only.

CREATE TABLE IF NOT EXISTS cached_quotes (
    symbol         TEXT        PRIMARY KEY,
    price          DOUBLE PRECISION NOT NULL DEFAULT 0,
    change         DOUBLE PRECISION NOT NULL DEFAULT 0,
    change_percent DOUBLE PRECISION NOT NULL DEFAULT 0,
    high           DOUBLE PRECISION NOT NULL DEFAULT 0,
    low            DOUBLE PRECISION NOT NULL DEFAULT 0,
    open           DOUBLE PRECISION NOT NULL DEFAULT 0,
    previous_close DOUBLE PRECISION NOT NULL DEFAULT 0,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Supports the /quotes/batch cutoff query (WHERE symbol = ANY($1) AND
-- updated_at > $2). Index is DESC because most reads want the newest rows.
CREATE INDEX IF NOT EXISTS cached_quotes_updated_at_idx
    ON cached_quotes (updated_at DESC);
