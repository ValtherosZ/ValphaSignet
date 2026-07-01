-- warm_runs: telemetry for each /cron/warm cycle (best-effort append).
CREATE TABLE IF NOT EXISTS warm_runs (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at TEXT NOT NULL,
    ms         INTEGER NOT NULL,
    fresh      INTEGER NOT NULL,
    failed     INTEGER NOT NULL,
    skipped    INTEGER NOT NULL DEFAULT 0,
    reason     TEXT
);

CREATE INDEX IF NOT EXISTS warm_runs_started_at_idx ON warm_runs (started_at DESC);
