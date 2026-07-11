-- ============================================
-- Migration 011: LINE OA Notification Preferences
-- Auth model: Clerk (user_id is TEXT). Service-role client bypasses RLS.
-- Stores per-user global LINE notification preference + account linking state.
-- ============================================

CREATE TABLE user_notification_preferences (
  user_id              TEXT PRIMARY KEY,                 -- Clerk id
  -- Global LINE toggle
  line_enabled         BOOLEAN NOT NULL DEFAULT false,
  -- LINE Account Linking (Messaging API)
  line_user_id         TEXT,                             -- LINE userId (Uxxx), set after verification
  line_linked_at       TIMESTAMPTZ,
  pending_link_code    TEXT,                             -- 6-digit code for account linking
  pending_link_expires TIMESTAMPTZ,                      -- code expiry (~10 min)
  -- Meta
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for webhook lookup: "find user by pending code"
CREATE INDEX idx_notif_pref_pending_code
  ON user_notification_preferences(pending_link_code)
  WHERE pending_link_code IS NOT NULL;

-- Index for webhook lookup: "find user by LINE userId" (unfollow events)
CREATE UNIQUE INDEX idx_notif_pref_line_user_id
  ON user_notification_preferences(line_user_id)
  WHERE line_user_id IS NOT NULL;

CREATE TRIGGER trg_notif_pref_updated BEFORE UPDATE ON user_notification_preferences
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ---- RLS: match the deny-anon model (server uses service_role) ----
ALTER TABLE user_notification_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "deny_anon_notif_pref" ON user_notification_preferences
  FOR ALL USING (false) WITH CHECK (false);
