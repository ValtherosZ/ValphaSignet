-- Shared Yahoo Finance crumb/cookie cache (cross-isolate).
-- Single-row table (id always = 1). Updated by whichever isolate fetches
-- a fresh crumb. Others read it to avoid redundant Yahoo homepage hits.
CREATE TABLE IF NOT EXISTS yahoo_crumb (
    id INTEGER PRIMARY KEY DEFAULT 1,
    crumb TEXT NOT NULL,
    cookie TEXT NOT NULL,
    ts INTEGER NOT NULL,
    CHECK (id = 1)
);
