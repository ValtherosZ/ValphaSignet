-- Price-history OHLCV cache for the /history/:symbol route.
-- One row per (symbol, range, interval) combo. The candles JSON blob stores
-- the cleaned OHLCVCandle[] returned by Yahoo Finance.
CREATE TABLE IF NOT EXISTS cached_history (
    symbol     TEXT    NOT NULL,
    range      TEXT    NOT NULL,
    interval   TEXT    NOT NULL DEFAULT '1d',
    candles    TEXT    NOT NULL,
    updated_at TEXT    NOT NULL,
    PRIMARY KEY (symbol, range, interval)
);
