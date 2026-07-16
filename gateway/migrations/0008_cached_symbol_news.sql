-- Per-symbol news cache (Finnhub company-news, 5min TTL).
-- Keyed by symbol so the Worker can serve cached articles without
-- hitting Finnhub on every request.
CREATE TABLE IF NOT EXISTS cached_symbol_news (
    symbol TEXT PRIMARY KEY,
    news_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
