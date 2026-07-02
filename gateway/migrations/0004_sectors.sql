-- cached_sectors: single JSON blob for aggregated sector performance data.
-- Mirrors cached_news semantics (single-row, atomic write) — sector data is
-- computed as one unit from the TradingView top-150 scan, so per-sector rows
-- would add complexity without benefit.
CREATE TABLE IF NOT EXISTS cached_sectors (
    id         INTEGER PRIMARY KEY DEFAULT 1,
    data       TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
