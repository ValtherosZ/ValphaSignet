-- 031: Web Push (W3C VAPID) device subscriptions.
--
-- Device-level push layered onto the in-app channel: a rule with `in_app`
-- also pushes to the user's registered browsers/devices (alert engine
-- batches a dispatch to the BFF, which sends via the `web-push` package —
-- no Firebase/FCM project needed; Chrome's push service IS FCM underneath,
-- Firefox/Mozilla and Safari/APNs all speak the same W3C protocol).
--
-- Apply via the Supabase SQL editor (live schema is hand-managed), then
-- keep this file as the documentation of intent.

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       text        NOT NULL,                 -- Clerk id
  endpoint      text        NOT NULL UNIQUE,          -- browser push-service URL (immutable identity)
  p256dh        text        NOT NULL,                 -- client public key (encryption)
  auth          text        NOT NULL,                 -- client auth secret
  platform      text        NOT NULL DEFAULT 'web',   -- web | ios-pwa | android-web
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_used_at  timestamptz
);

-- Per-user fanout (send path lists by user_id).
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx
  ON push_subscriptions (user_id);

-- Service-role only (registration via the authed BFF; no client access).
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
