-- ============================================
-- Disable RLS for single-user mode
-- ============================================

ALTER TABLE assets DISABLE ROW LEVEL SECURITY;
ALTER TABLE closed_trades DISABLE ROW LEVEL SECURITY;
ALTER TABLE strategies DISABLE ROW LEVEL SECURITY;
ALTER TABLE fundamental_data DISABLE ROW LEVEL SECURITY;
ALTER TABLE price_history DISABLE ROW LEVEL SECURITY;
ALTER TABLE alert_rules DISABLE ROW LEVEL SECURITY;
ALTER TABLE notifications DISABLE ROW LEVEL SECURITY;
ALTER TABLE wallet_settings DISABLE ROW LEVEL SECURITY;

-- Increment trigger count helper
CREATE OR REPLACE FUNCTION increment_trigger_count(rule_id UUID)
RETURNS void AS $$
  UPDATE alert_rules SET trigger_count = trigger_count + 1 WHERE id = rule_id;
$$ LANGUAGE sql;
