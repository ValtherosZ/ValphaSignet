-- 0013: D1 cron stamps — part of the KV write diet (#218).
-- Moves the last-run stamps from KV (second-largest write source, ~454/day)
-- to D1 (free tier: 100k writes/day). The stamps are tiny key→timestamp
-- rows written every tick by the guarded cron jobs.
CREATE TABLE IF NOT EXISTS cron_stamps (
  job TEXT PRIMARY KEY,
  ts  INTEGER NOT NULL
);
