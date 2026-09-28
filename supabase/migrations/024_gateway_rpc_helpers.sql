-- 024_gateway_rpc_helpers.sql — Postgres functions the Worker gateway calls
-- to collapse multi-round-trip patterns into single calls (gateway review
-- P1-7). IDEMPOTENT (CREATE OR REPLACE) — safe to re-run.
--
-- APPLY VIA THE SUPABASE DASHBOARD SQL EDITOR (the live schema is
-- hand-managed; NEVER `supabase db push` — see AGENTS.md). Every gateway
-- caller falls back to the legacy multi-call path until this is applied,
-- so application timing is flexible (no deploy coordination needed).

-- batch_touch_rules: one call for the alert tick's per-minute rule touches
-- (was one PATCH per rule per minute — write amplification growing linearly
-- with rule count). p_patches: [{id, lev, bump}] — lev = last_evaluated_value
-- (null = leave unchanged), bump = trigger_count + 1.
CREATE OR REPLACE FUNCTION batch_touch_rules(p_patches jsonb)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  r jsonb;
BEGIN
  FOR r IN SELECT * FROM jsonb_array_elements(p_patches) LOOP
    UPDATE alert_rules SET
      last_evaluated_value = COALESCE((r->>'lev')::numeric, last_evaluated_value),
      trigger_count = trigger_count + CASE WHEN (r->>'bump')::boolean THEN 1 ELSE 0 END
    WHERE id = (r->>'id')::uuid;
  END LOOP;
END;
$$;

-- add_watchlist_item: atomic append (max(sort_order) + 1 computed in the
-- same statement) — closes the concurrent-add duplicate-sort_order race the
-- read-then-insert client path had. Returns the new row (PostgREST shape).
CREATE OR REPLACE FUNCTION add_watchlist_item(p_user_id uuid, p_symbol text, p_name text)
RETURNS SETOF watchlist
LANGUAGE plpgsql
AS $$
DECLARE
  new_row watchlist;
BEGIN
  INSERT INTO watchlist (user_id, symbol, name, notes, sort_order)
  VALUES (
    p_user_id,
    p_symbol,
    p_name,
    NULL,
    COALESCE((SELECT MAX(sort_order) FROM watchlist WHERE user_id = p_user_id), -1) + 1
  )
  RETURNING * INTO new_row;
  RETURN NEXT new_row;
END;
$$;

-- reorder_watchlist: single-statement reorder (was N parallel PATCHes from
-- the client, one per symbol).
CREATE OR REPLACE FUNCTION reorder_watchlist(p_user_id uuid, p_symbols text[])
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE watchlist w
  SET sort_order = o.ord
  FROM (
    SELECT s AS symbol, ord - 1 AS ord
    FROM unnest(p_symbols) WITH ORDINALITY AS t(s, ord)
  ) o
  WHERE w.user_id = p_user_id AND w.symbol = o.symbol;
END;
$$;

-- held_symbols: DISTINCT held symbols in Postgres (was a full assets scan
-- transferred to the Worker and deduped in JS every minute).
CREATE OR REPLACE FUNCTION held_symbols()
RETURNS TABLE(symbol text)
LANGUAGE sql
STABLE
AS $$
  SELECT DISTINCT UPPER(symbol) AS symbol
  FROM assets
  WHERE is_active = true AND symbol IS NOT NULL
  ORDER BY 1
$$;
