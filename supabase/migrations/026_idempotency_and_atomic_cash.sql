-- 026_idempotency_and_atomic_cash.sql — money-safety primitives (CRUD audit
-- CR-A/CR-B). IDEMPOTENT — safe to re-run.
--
-- APPLY VIA THE SUPABASE DASHBOARD SQL EDITOR (hand-managed schema; NEVER
-- `supabase db push` — see AGENTS.md). All callers DEGRADE GRACEFULLY until
-- applied: missing idempotency table → dedup skipped (legacy behavior);
-- missing adjust_cash RPC → the old read-then-update wallet path.

-- 1) Idempotency keys: the first claim of (user_id, key) wins; a duplicate
--    insert hits the PK and is rejected server-side. Double-clicks, Enter
--    auto-repeat, timeout-and-retry, and two-tab submits send the SAME
--    client-generated key, so the second execution becomes a no-op.
CREATE TABLE IF NOT EXISTS idempotency_keys (
  user_id UUID NOT NULL,
  key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);
ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
-- No policies: service-role only (same authority model as the rest of the
-- pipeline). Keys are single-use markers — pruned after 7 days.
CREATE INDEX IF NOT EXISTS idx_idempotency_keys_created ON idempotency_keys (created_at);

-- 2) Atomic cash adjustment: the sufficiency check and the update are ONE
--    statement — two concurrent withdrawals can no longer both pass a stale
--    read and drive cash negative (the old read-then-act race). Raises
--    INSUFFICIENT_CASH when the floor would be crossed; returns the new
--    balance (also removes the post-update re-read the old path needed).
CREATE OR REPLACE FUNCTION adjust_cash(p_user_id uuid, p_delta numeric, p_floor numeric DEFAULT 0)
RETURNS numeric
LANGUAGE plpgsql
AS $$
DECLARE
  new_balance numeric;
BEGIN
  UPDATE wallet_settings
  SET cash_balance = cash_balance + p_delta
  WHERE user_id = p_user_id AND cash_balance + p_delta >= p_floor
  RETURNING cash_balance INTO new_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INSUFFICIENT_CASH';
  END IF;
  RETURN new_balance;
END;
$$;
