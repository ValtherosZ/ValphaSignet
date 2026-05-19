-- ============================================
-- Migration 007: Per-user RLS policies
-- Server-side uses service_role key (bypasses RLS)
-- Anon key is denied access to user-scoped tables
-- ============================================

-- Drop permissive "Allow all" policies
DROP POLICY IF EXISTS "Allow all" ON assets;
DROP POLICY IF EXISTS "Allow all" ON closed_trades;
DROP POLICY IF EXISTS "Allow all" ON strategies;
DROP POLICY IF EXISTS "Allow all" ON fundamental_data;
DROP POLICY IF EXISTS "Allow all" ON price_history;
DROP POLICY IF EXISTS "Allow all" ON alert_rules;
DROP POLICY IF EXISTS "Allow all" ON notifications;
DROP POLICY IF EXISTS "Allow all" ON wallet_settings;
DROP POLICY IF EXISTS "Allow all" ON watchlist;
DROP POLICY IF EXISTS "Allow all" ON trade_journal;
DROP POLICY IF EXISTS "Allow all for anon" ON balance_entries;
DROP POLICY IF EXISTS "Allow read write for all" ON cached_quotes;

-- User-scoped tables: deny all for anon (server uses service_role key)
CREATE POLICY "deny_anon" ON assets FOR ALL USING (false) WITH CHECK (false);
CREATE POLICY "deny_anon" ON closed_trades FOR ALL USING (false) WITH CHECK (false);
CREATE POLICY "deny_anon" ON strategies FOR ALL USING (false) WITH CHECK (false);
CREATE POLICY "deny_anon" ON alert_rules FOR ALL USING (false) WITH CHECK (false);
CREATE POLICY "deny_anon" ON notifications FOR ALL USING (false) WITH CHECK (false);
CREATE POLICY "deny_anon" ON wallet_settings FOR ALL USING (false) WITH CHECK (false);
CREATE POLICY "deny_anon" ON watchlist FOR ALL USING (false) WITH CHECK (false);
CREATE POLICY "deny_anon" ON trade_journal FOR ALL USING (false) WITH CHECK (false);
CREATE POLICY "deny_anon" ON balance_entries FOR ALL USING (false) WITH CHECK (false);

-- Shared tables (no user_id): allow read-only for anon
CREATE POLICY "allow_read" ON cached_quotes FOR SELECT USING (true);
CREATE POLICY "allow_read" ON fundamental_data FOR SELECT USING (true);
CREATE POLICY "allow_read" ON price_history FOR SELECT USING (true);
