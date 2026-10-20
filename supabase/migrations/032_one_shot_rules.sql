-- 032: One-shot alert rules — fire a single time, then auto-deactivate.
--
-- one_shot=true rules flip is_active=false right after their first
-- successful trigger (both pipelines), showing up as "⏸ fired" in the
-- rules list. The cooldown stays as an extra guard for the cross-edge case.
--
-- Apply via the Supabase SQL editor (live schema is hand-managed), then
-- keep this file as the documentation of intent.
ALTER TABLE alert_rules
  ADD COLUMN IF NOT EXISTS one_shot BOOLEAN NOT NULL DEFAULT false;
