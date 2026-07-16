-- AI insight cache — prevents redundant Llama/Nemotron calls for the same
-- symbol+hour or economic event. Stock insights TTL 1h, economic 7d.
CREATE TABLE IF NOT EXISTS ai_insights (
    cache_key TEXT NOT NULL,
    model TEXT NOT NULL,
    insight TEXT NOT NULL,
    sources TEXT,
    news_count INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    PRIMARY KEY (cache_key, model)
);
