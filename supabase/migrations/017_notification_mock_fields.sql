-- 017: Notification card mock-parity fields.
-- The landing mock (marketing/mock/ChartOverlays.svelte) advertises:
--   rule context, price + delta, AI "Likely:" one-liner, delivery channels.
-- The notifications table carried only current_value/threshold_value/message,
-- so the app could not render delta, the AI one-liner, or delivery tags.
-- All columns are nullable/defaulted: existing rows and readers stay valid.

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS delta_value DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS delta_percent DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS channels TEXT[] NOT NULL DEFAULT '{in_app}',
  ADD COLUMN IF NOT EXISTS insight TEXT,
  ADD COLUMN IF NOT EXISTS condition TEXT;

COMMENT ON COLUMN notifications.delta_value IS 'Absolute price change vs previous close at alert time.';
COMMENT ON COLUMN notifications.delta_percent IS 'Percent change vs previous close at alert time.';
COMMENT ON COLUMN notifications.channels IS 'Delivery channels that actually succeeded: in_app, line, email.';
COMMENT ON COLUMN notifications.insight IS 'AI one-liner explaining the move (rendered as the "Likely:" line).';
COMMENT ON COLUMN notifications.condition IS 'Human-readable rule condition at fire time, e.g. ">= 178" (gateway buildConditionLabel).';
