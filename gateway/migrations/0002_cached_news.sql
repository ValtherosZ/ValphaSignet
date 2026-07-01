-- cached_news: single JSON blob per category, written-through by /news and /cron/warm-news.
-- Mirrors the BFF's cached_news semantics (key -> items) in SQLite form.
CREATE TABLE IF NOT EXISTS cached_news (
    category   TEXT PRIMARY KEY,
    items      TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
