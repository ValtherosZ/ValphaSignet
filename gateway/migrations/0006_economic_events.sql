-- Economic calendar events from Forex Factory (cached weekly).
-- Single JSON blob per week range — same pattern as cached_news.
CREATE TABLE IF NOT EXISTS economic_events (
    id          INTEGER PRIMARY KEY DEFAULT 1,
    events      TEXT    NOT NULL DEFAULT '[]',
    updated_at  TEXT    NOT NULL
);
INSERT OR IGNORE INTO economic_events (id, events, updated_at) VALUES (1, '[]', '1970-01-01T00:00:00Z');

-- Track which economic alerts have been sent to avoid duplicate notifications.
CREATE TABLE IF NOT EXISTS economic_alerts_sent (
    event_key   TEXT    NOT NULL,
    user_id     TEXT    NOT NULL,
    channel     TEXT    NOT NULL,
    sent_at     TEXT    NOT NULL,
    PRIMARY KEY (event_key, user_id, channel)
);
