-- Migration 014: Alert rule + notification schema fixes.
--
-- 1. last_evaluated_value: referenced in code since launch for crossing
--    detection (crosses_above / crosses_below) but missing from tracked
--    migrations. Added here for reproducibility (IF NOT EXISTS = no-op if
--    already present from a manual dashboard edit).
--
-- 2. notifications.type / severity / action_url: same situation — used by
--    the app since launch but not in migration 001.
--
-- 3. cooldown_minutes CHECK constraint: prevents 0 (which disables flood
--    protection entirely — rule fires every cron tick). Existing rows with
--    cooldown_minutes < 1 are clamped to 1 first.

-- 1. alert_rules.last_evaluated_value
ALTER TABLE alert_rules
  ADD COLUMN IF NOT EXISTS last_evaluated_value DOUBLE PRECISION;

-- 2. notifications columns
ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'smart';

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS severity TEXT NOT NULL DEFAULT 'info';

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS action_url TEXT;

-- 3. cooldown_minutes floor
UPDATE alert_rules SET cooldown_minutes = 1 WHERE cooldown_minutes < 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'alert_rules'
      AND constraint_name = 'alert_rules_cooldown_minutes_check'
  ) THEN
    ALTER TABLE alert_rules
      ADD CONSTRAINT alert_rules_cooldown_minutes_check CHECK (cooldown_minutes >= 1);
  END IF;
END $$;
