-- Sector-aggregate cache for the /sectors route.
-- Single-row JSON blob (same pattern as cached_news).
CREATE TABLE IF NOT EXISTS cached_sectors (
    id          INTEGER PRIMARY KEY DEFAULT 1,
    data        TEXT    NOT NULL DEFAULT '[]',
    updated_at  TEXT    NOT NULL
);
INSERT OR IGNORE INTO cached_sectors (id, data, updated_at) VALUES (1, '[]', '1970-01-01T00:00:00Z');
