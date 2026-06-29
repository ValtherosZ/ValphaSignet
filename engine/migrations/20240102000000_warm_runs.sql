-- warm_runs: execution log for warm cycles (cron + admin refresh).
--
-- Written on every /cron/warm and /admin/refresh call so execution can be
-- verified without relying on Vercel function logs or the dashboard cron
-- history. The engine's self-healing DDL (db.rs) mirrors this; this file
-- exists for standalone engine setup and documentation parity with
-- cached_quotes.
--
-- No retention/pruning — at ~1-3 runs/day growth is negligible.

CREATE TABLE IF NOT EXISTS warm_runs (
    id          BIGSERIAL    PRIMARY KEY,
    ran_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    source      TEXT         NOT NULL,
    ok          BOOLEAN      NOT NULL,
    fresh       INTEGER      NOT NULL DEFAULT 0,
    failed      INTEGER      NOT NULL DEFAULT 0,
    ms          BIGINT       NOT NULL DEFAULT 0,
    skipped     BOOLEAN      NOT NULL DEFAULT false,
    reason      TEXT
);

-- Recent-runs query (ORDER BY ran_at DESC LIMIT N) benefits from a DESC index.
CREATE INDEX IF NOT EXISTS warm_runs_ran_at_idx
    ON warm_runs (ran_at DESC);
