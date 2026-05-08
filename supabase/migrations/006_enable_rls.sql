-- ============================================
-- Migration 006: Enable RLS on all tables
-- ============================================

ALTER TABLE assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE closed_trades ENABLE ROW LEVEL SECURITY;
ALTER TABLE strategies ENABLE ROW LEVEL SECURITY;
ALTER TABLE fundamental_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE alert_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE wallet_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE watchlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_journal ENABLE ROW LEVEL SECURITY;
ALTER TABLE balance_entries ENABLE ROW LEVEL SECURITY;

-- Drop old permissive policy from balance_entries if exists
DROP POLICY IF EXISTS "Allow all for anon" ON balance_entries;

CREATE POLICY "Allow all" ON assets FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all" ON closed_trades FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all" ON strategies FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all" ON fundamental_data FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all" ON price_history FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all" ON alert_rules FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all" ON notifications FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all" ON wallet_settings FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all" ON watchlist FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all" ON trade_journal FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all" ON balance_entries FOR ALL USING (true) WITH CHECK (true);
