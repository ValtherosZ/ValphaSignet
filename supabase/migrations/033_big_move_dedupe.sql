-- 033: Big-move dedupe ledger — decouples same-day dedupe from the
-- notifications table.
--
-- Problem: the browser POST path (findTodayBigMove) and the big-moves cron
-- deduped against notifications rows themselves. "Mark all read" →
-- "Clear read" hard-deletes those rows, so the dedupe marker died with them:
-- a second device (fresh localStorage) or the 16:30 UTC cron then re-detected
-- the SAME old move and re-inserted it — the "old big move comes back after
-- clearing" bug.
--
-- Fix: a tiny append-only ledger (the line_logs / telegram_logs pattern).
-- Producers (browser POST + cron) must CLAIM (user_id, symbol, today) via
-- INSERT … ON CONFLICT DO NOTHING before inserting the notification row.
-- Nothing ever deletes today's marker, so clearing notifications can never
-- resurrect a same-day big move. Retention (7 days) rides the big-moves cron.
--
-- Apply via the Supabase SQL editor (live schema is hand-managed), then keep
-- this file as the documentation of intent.

CREATE TABLE IF NOT EXISTS big_move_dedupe (
  user_id    TEXT        NOT NULL,
  symbol     TEXT        NOT NULL,
  alert_date DATE        NOT NULL DEFAULT current_date,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, symbol, alert_date)
);

-- Backfill today's rows so the deploy doesn't reset today's dedupe window
-- (moves already alerted today must not re-alert once the new code ships).
INSERT INTO big_move_dedupe (user_id, symbol, alert_date)
SELECT DISTINCT user_id, symbol, current_date
FROM notifications
WHERE type = 'big_move'
  AND created_at >= current_date
ON CONFLICT DO NOTHING;
