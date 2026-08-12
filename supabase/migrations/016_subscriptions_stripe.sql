-- ============================================
-- Migration 016: 3-tier subscriptions + Stripe linkage
-- Adds the 'investor' tier (top paid plan above 'premium') and columns to
-- link a user_profile to their Stripe customer/subscription so webhook events
-- can drive subscription_status automatically (no manual DB upgrades).
-- ============================================

-- 1. New top tier in the subscription_status enum.
ALTER TYPE subscription_status ADD VALUE IF NOT EXISTS 'investor';

-- 2. Stripe linkage on user_profiles.
-- stripe_customer_id: stable across subscriptions → maps subscription events
--   (which key off the customer, not the session) back to the Clerk user.
-- stripe_subscription_id: the active subscription id (cleared on cancel).
ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT,
  ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT;

-- Look up a user by their Stripe customer id (webhook → user resolution).
CREATE INDEX IF NOT EXISTS idx_user_profiles_stripe_customer
  ON user_profiles(stripe_customer_id)
  WHERE stripe_customer_id IS NOT NULL;
