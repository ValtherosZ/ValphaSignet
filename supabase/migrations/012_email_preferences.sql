-- ============================================
-- Migration 012: Email Notification Preferences
-- Adds email_enabled (alert emails) and email_digest_enabled (daily digest email)
-- to user_notification_preferences.
-- ============================================

ALTER TABLE user_notification_preferences
  ADD COLUMN email_enabled         BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN email_digest_enabled  BOOLEAN NOT NULL DEFAULT false;
