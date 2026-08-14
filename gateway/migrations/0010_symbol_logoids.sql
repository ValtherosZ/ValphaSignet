-- symbol_logoids: permanent symbol → TradingView logoid slug cache
-- (queried by routes/logoid.ts; previously created out-of-band — this makes
-- fresh environments consistent with the live D1).
CREATE TABLE IF NOT EXISTS symbol_logoids (
    symbol     TEXT NOT NULL PRIMARY KEY,
    logoid     TEXT NOT NULL,
    exchange   TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
