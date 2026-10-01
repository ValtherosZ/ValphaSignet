-- ============================================
-- Migration 027: LINE link hardening
--
-- Makes pending link codes collision-proof. 011 created a PLAIN index on
-- pending_link_code; if two users ever held the same active 6-digit code,
-- getByLinkCode's .maybeSingle() would error (multiple rows) and fail the
-- webhook with a 500. A UNIQUE partial index makes that impossible, and
-- generateLinkCode retries (23505) on the astronomically rare collision.
--
-- NOTE: the live schema is HAND-MANAGED (dashboard SQL editor) — apply this
-- by pasting into the SQL editor, this file mirrors it. Idempotent: safe to
-- re-run. (See AGENTS.md gotchas; never run `supabase db push` blind.)
-- ============================================

-- Drop the superseded plain index from 011 (if present).
DROP INDEX IF EXISTS idx_notif_pref_pending_code;

-- One active code can exist at a time across ALL users.
CREATE UNIQUE INDEX IF NOT EXISTS idx_notif_pref_pending_code_uniq
  ON user_notification_preferences(pending_link_code)
  WHERE pending_link_code IS NOT NULL;
