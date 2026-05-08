-- ============================================
-- Migration 005: Change user_id from UUID to TEXT
-- Clerk user IDs are strings like "user_3DO9IZetnIcGugMfIkhaUxl77Jy"
-- which are not valid UUIDs
-- ============================================

ALTER TABLE assets ALTER COLUMN user_id TYPE TEXT USING user_id::TEXT;
ALTER TABLE closed_trades ALTER COLUMN user_id TYPE TEXT USING user_id::TEXT;
ALTER TABLE strategies ALTER COLUMN user_id TYPE TEXT USING user_id::TEXT;
ALTER TABLE alert_rules ALTER COLUMN user_id TYPE TEXT USING user_id::TEXT;
ALTER TABLE notifications ALTER COLUMN user_id TYPE TEXT USING user_id::TEXT;
ALTER TABLE wallet_settings ALTER COLUMN user_id TYPE TEXT USING user_id::TEXT;
ALTER TABLE watchlist ALTER COLUMN user_id TYPE TEXT USING user_id::TEXT;
ALTER TABLE trade_journal ALTER COLUMN user_id TYPE TEXT USING user_id::TEXT;
ALTER TABLE balance_entries ALTER COLUMN user_id TYPE TEXT USING user_id::TEXT;

-- Drop old unique constraint on wallet_settings (was UUID-based)
ALTER TABLE wallet_settings DROP CONSTRAINT IF EXISTS wallet_settings_user_id_key;
ALTER TABLE wallet_settings ADD CONSTRAINT wallet_settings_user_id_key UNIQUE (user_id);

-- Drop old unique constraint on assets (was UUID-based)
ALTER TABLE assets DROP CONSTRAINT IF EXISTS assets_user_id_symbol_is_active_key;
ALTER TABLE assets ADD CONSTRAINT assets_user_id_symbol_is_active_key UNIQUE (user_id, symbol, is_active);

-- Drop old unique constraint on watchlist (was UUID-based)
ALTER TABLE watchlist DROP CONSTRAINT IF EXISTS idx_watchlist_user_symbol;
ALTER TABLE watchlist ADD CONSTRAINT idx_watchlist_user_symbol UNIQUE (user_id, symbol);

-- Update foreign key types (closed_trades.asset_id stays UUID, but user_id refs are now TEXT)
-- The FK references between tables that use user_id are implicit (no FK constraints on user_id)
-- so no FK type changes needed
