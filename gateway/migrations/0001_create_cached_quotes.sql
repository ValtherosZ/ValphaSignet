-- cached_quotes: L2 persistent quote cache (D1 / SQLite flavour).
-- Replaces engine/migrations/20240101000000_cached_quotes.sql (Postgres).
-- Applies via: wrangler d1 migrations apply valphasignet --remote (and --local).
CREATE TABLE IF NOT EXISTS cached_quotes (
    symbol         TEXT PRIMARY KEY,
    price          REAL NOT NULL DEFAULT 0,
    change         REAL NOT NULL DEFAULT 0,
    change_percent REAL NOT NULL DEFAULT 0,
    high           REAL NOT NULL DEFAULT 0,
    low            REAL NOT NULL DEFAULT 0,
    open           REAL NOT NULL DEFAULT 0,
    previous_close REAL NOT NULL DEFAULT 0,
    updated_at     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS cached_quotes_updated_at_idx
    ON cached_quotes (updated_at DESC);
