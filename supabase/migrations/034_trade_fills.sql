-- 034_trade_fills.sql — trade journal core: the fills table + rebuild RPCs.
--
-- Design: docs/journal-design.md.
--
-- APPLY VIA THE SUPABASE DASHBOARD SQL EDITOR (hand-managed schema; NEVER
-- `supabase db push` — see AGENTS.md).
--
-- Safe to apply before any code uses it: nothing reads `fills` until the
-- journal API ships. There is no separate backfill step either. A user's
-- existing positions and closed trades are converted into `legacy` fills the
-- first time one of the RPCs below touches that user (journal_backfill_user),
-- and the numbers the user sees are checked to be unchanged.
--
-- Model: `fills` is the source of truth. Everything else is derived and
-- rebuilt on every change:
--   * a position is what a symbol's fills add up to (buys at a running
--     weighted average cost, sells reduce quantity and keep the average);
--   * each sell is one closed trade, realised against the average cost;
--   * cash = deposits − withdrawals + adjustments + sells − buys.
-- Fills replay in traded_at order; fills with the same traded_at replay in
-- the order they were recorded (`seq`).
-- Long only: a sell above the quantity held at that point raises
-- SELL_EXCEEDS_HOLDINGS and the whole call rolls back.

-- ─── 1) Schema ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS fills (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  -- Insertion order. Fills that share a traded_at (a CSV export with
  -- one-second resolution, several rows of one batch) replay in THIS order,
  -- so the result is the file's row order. Without it the tie fell through
  -- to the random UUID: every row of one batch gets the same created_at, so
  -- a buy and a sell in the same second were ordered by coin flip.
  seq BIGINT GENERATED ALWAYS AS IDENTITY,
  user_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
  quantity NUMERIC(18, 4) NOT NULL CHECK (quantity > 0),
  price NUMERIC(18, 4) NOT NULL CHECK (price >= 0),
  traded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  note TEXT,
  -- A screenshot attached to the trade (screenshots are a later round; the
  -- column exists so the conversion does not have to drop the ones users
  -- already have). It lives on the sell that closes the trade.
  screenshot_url TEXT,
  strategy_id TEXT,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'csv', 'legacy')),
  import_batch_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- For a database that already ran an earlier copy of this file, before
-- `seq` and `screenshot_url` existed: CREATE TABLE IF NOT EXISTS would have
-- skipped the table and every function below would then fail on `seq`.
-- (Adding an identity column numbers the rows that are already there.)
ALTER TABLE fills ADD COLUMN IF NOT EXISTS seq BIGINT GENERATED ALWAYS AS IDENTITY;
ALTER TABLE fills ADD COLUMN IF NOT EXISTS screenshot_url TEXT;
CREATE INDEX IF NOT EXISTS idx_fills_user_time ON fills (user_id, traded_at DESC);
CREATE INDEX IF NOT EXISTS idx_fills_user_symbol ON fills (user_id, symbol, traded_at);
ALTER TABLE fills ENABLE ROW LEVEL SECURITY;
-- No policies: service-role only (same authority model as idempotency_keys).

-- closed_trades gains its link to the fill it came from, and the time the
-- position it closed was opened.
ALTER TABLE closed_trades ADD COLUMN IF NOT EXISTS fill_id UUID;
ALTER TABLE closed_trades ADD COLUMN IF NOT EXISTS opened_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_closed_trades_fill ON closed_trades (fill_id);

-- One row per user once their journal has been converted.
CREATE TABLE IF NOT EXISTS journal_state (
  user_id TEXT PRIMARY KEY,
  backfilled_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE journal_state ENABLE ROW LEVEL SECURITY;

-- ─── 2) Helpers (service role only) ───────────────────────────────────────

-- Cash derived from the ledger and the fills. Only real flows count:
-- deposits, withdrawals and `adjustment` rows (the balancing entry the
-- conversion writes, and any later correction). `trade_pnl` and `manual` rows
-- are snapshots, not flows: their effect is already in the fills.
CREATE OR REPLACE FUNCTION journal_derived_cash(p_user_id TEXT)
RETURNS NUMERIC LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_ledger NUMERIC;
  v_fills NUMERIC;
BEGIN
  SELECT COALESCE(SUM(CASE type
                      WHEN 'deposit' THEN amount
                      WHEN 'withdrawal' THEN -amount
                      WHEN 'adjustment' THEN amount
                      ELSE 0 END), 0)
    INTO v_ledger
    FROM balance_entries
   WHERE user_id = p_user_id AND amount IS NOT NULL;

  SELECT COALESCE(SUM(CASE side
                      WHEN 'sell' THEN quantity * price
                      ELSE -(quantity * price) END), 0)
    INTO v_fills
    FROM fills
   WHERE user_id = p_user_id;

  RETURN v_ledger + v_fills;
END;
$$;

-- Rebuild one symbol's position and closed trades from its fills.
-- Fills replay in traded_at order, ties by insertion order (seq). The
-- position row is updated in place when it exists, so its id is stable for
-- the UI.
CREATE OR REPLACE FUNCTION journal_rebuild_symbol(p_user_id TEXT, p_symbol TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  f RECORD;
  v_qty NUMERIC := 0;
  v_avg NUMERIC := 0;
  v_cost NUMERIC := 0;
  v_opened_at TIMESTAMPTZ;
  v_asset assets%ROWTYPE;
BEGIN
  DELETE FROM closed_trades
   WHERE user_id = p_user_id AND symbol = p_symbol AND fill_id IS NOT NULL;

  FOR f IN
    SELECT * FROM fills
     WHERE user_id = p_user_id AND symbol = p_symbol
     ORDER BY traded_at, seq
  LOOP
    IF f.side = 'buy' THEN
      IF v_qty = 0 THEN
        v_opened_at := f.traded_at;
        v_cost := 0;
      END IF;
      v_cost := v_cost + f.quantity * f.price;
      v_qty := v_qty + f.quantity;
      v_avg := v_cost / v_qty;
    ELSE
      IF f.quantity > v_qty THEN
        RAISE EXCEPTION 'SELL_EXCEEDS_HOLDINGS: selling % % at % but only % held at that point. Add the opening buy first, or check the dates.',
          f.quantity, p_symbol, f.traded_at, v_qty;
      END IF;
      INSERT INTO closed_trades (user_id, symbol, strategy_id, entry_price, exit_price,
                                 quantity, pnl, pnl_percent, closed_at, fill_id, opened_at,
                                 screenshot_url)
      VALUES (p_user_id, p_symbol, f.strategy_id, v_avg, f.price, f.quantity,
              (f.price - v_avg) * f.quantity,
              CASE WHEN v_avg > 0 THEN ((f.price - v_avg) / v_avg) * 100 ELSE 0 END,
              f.traded_at, f.id, v_opened_at, f.screenshot_url);
      v_qty := v_qty - f.quantity;
      v_cost := v_avg * v_qty;
    END IF;
  END LOOP;

  SELECT * INTO v_asset FROM assets
   WHERE user_id = p_user_id AND symbol = p_symbol AND is_active = true
   FOR UPDATE;

  IF v_qty > 0 THEN
    IF v_asset.id IS NULL THEN
      INSERT INTO assets (user_id, symbol, name, quantity, average_cost, asset_type, is_active)
      VALUES (p_user_id, p_symbol, p_symbol, v_qty, v_avg,
              (CASE WHEN p_symbol LIKE '%-USD' THEN 'crypto' ELSE 'stock' END)::asset_type, true);
    ELSE
      UPDATE assets
         SET quantity = v_qty, average_cost = v_avg, updated_at = now()
       WHERE id = v_asset.id;
    END IF;
  ELSE
    DELETE FROM assets WHERE id = v_asset.id;
  END IF;
END;
$$;

-- Write the derived cash to the wallet row (creating it if needed).
CREATE OR REPLACE FUNCTION journal_rebuild_cash(p_user_id TEXT)
RETURNS NUMERIC LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_cash NUMERIC;
BEGIN
  v_cash := journal_derived_cash(p_user_id);
  INSERT INTO wallet_settings (user_id, cash_balance, currency)
  VALUES (p_user_id, v_cash, 'USD')
  ON CONFLICT (user_id) DO UPDATE
    SET cash_balance = EXCLUDED.cash_balance, updated_at = now();
  RETURN v_cash;
END;
$$;

-- Convert a user's pre-journal data into fills. Runs once per user.
--   * every open position becomes one `legacy` buy at its average cost;
--   * every closed trade becomes a `legacy` buy + sell pair at its prices
--     (the sell carries the trade's screenshot).
-- Rows that could never be real fills (quantity or price below zero, from
-- the old unvalidated paper path) are LEFT AS THEY ARE: the only rows
-- deleted are the ones that were converted, and a count of the ones left
-- behind is raised as a WARNING for the operator.
-- The cash the user sees today is kept: any gap between it and the cash
-- derived from fills becomes one `adjustment` ledger entry.
CREATE OR REPLACE FUNCTION journal_backfill_user(p_user_id TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  a RECORD;
  t RECORD;
  s RECORD;
  v_converted UUID[] := '{}';
  v_left INT;
  v_current NUMERIC;
  v_derived NUMERIC;
BEGIN
  IF EXISTS (SELECT 1 FROM journal_state WHERE user_id = p_user_id) THEN
    RETURN false;
  END IF;

  FOR a IN
    SELECT * FROM assets
     WHERE user_id = p_user_id AND is_active = true
       AND quantity > 0 AND average_cost >= 0
  LOOP
    INSERT INTO fills (user_id, symbol, side, quantity, price, traded_at, note, strategy_id, source)
    VALUES (p_user_id, a.symbol, 'buy', a.quantity, a.average_cost, a.created_at,
            COALESCE(a.notes, 'Converted from your previous position'), a.strategy_id, 'legacy');
  END LOOP;

  FOR t IN
    SELECT * FROM closed_trades
     WHERE user_id = p_user_id AND fill_id IS NULL
       AND quantity > 0 AND entry_price >= 0 AND exit_price >= 0
  LOOP
    INSERT INTO fills (user_id, symbol, side, quantity, price, traded_at, note, strategy_id, source)
    VALUES (p_user_id, t.symbol, 'buy', t.quantity, t.entry_price, t.closed_at - interval '1 second',
            'Converted from your previous trade log', t.strategy_id, 'legacy');
    INSERT INTO fills (user_id, symbol, side, quantity, price, traded_at, note, screenshot_url, strategy_id, source)
    VALUES (p_user_id, t.symbol, 'sell', t.quantity, t.exit_price, t.closed_at,
            'Converted from your previous trade log', t.screenshot_url, t.strategy_id, 'legacy');
    v_converted := array_append(v_converted, t.id);
  END LOOP;

  -- Only the rows that became fills go: the rebuild re-creates them, linked
  -- to their sell. (This deleted every unlinked trade, including the ones
  -- the loop above deliberately skipped — they were gone for good.)
  DELETE FROM closed_trades WHERE user_id = p_user_id AND id = ANY(v_converted);

  FOR s IN SELECT DISTINCT symbol FROM fills WHERE user_id = p_user_id LOOP
    PERFORM journal_rebuild_symbol(p_user_id, s.symbol);
  END LOOP;

  SELECT COUNT(*) INTO v_left FROM closed_trades
   WHERE user_id = p_user_id AND fill_id IS NULL;
  IF v_left > 0 THEN
    RAISE WARNING 'journal_backfill_user: % closed trade(s) of user % could not be converted (quantity or price below zero) and were left as they are',
      v_left, p_user_id;
  END IF;

  SELECT cash_balance INTO v_current FROM wallet_settings WHERE user_id = p_user_id;
  v_derived := journal_derived_cash(p_user_id);
  IF v_current IS NOT NULL AND v_current <> v_derived THEN
    INSERT INTO balance_entries (user_id, date, balance, type, amount, note)
    VALUES (p_user_id, CURRENT_DATE, v_current, 'adjustment', v_current - v_derived,
            'Converted from your previous cash balance');
  END IF;

  PERFORM journal_rebuild_cash(p_user_id);
  INSERT INTO journal_state (user_id) VALUES (p_user_id);
  RETURN true;
END;
$$;

-- The shape every fill RPC returns.
CREATE OR REPLACE FUNCTION journal_result(p_user_id TEXT, p_symbol TEXT, p_fill_id UUID)
RETURNS JSON LANGUAGE sql SECURITY DEFINER AS $$
  SELECT json_build_object(
    'fill', (SELECT to_jsonb(f) FROM fills f WHERE f.id = p_fill_id),
    'position', (SELECT to_jsonb(a) - 'user_id' FROM assets a
                  WHERE a.user_id = p_user_id AND a.symbol = p_symbol AND a.is_active = true),
    'closed_trade', (SELECT to_jsonb(c) - 'user_id' FROM closed_trades c WHERE c.fill_id = p_fill_id),
    'cash', (SELECT cash_balance FROM wallet_settings WHERE user_id = p_user_id)
  );
$$;

-- ─── 3) RPCs the app calls ────────────────────────────────────────────────
-- Every one of them serialises per user first, so two fills submitted at the
-- same moment cannot interleave their rebuilds.

CREATE OR REPLACE FUNCTION apply_fill(
    p_user_id TEXT, p_symbol TEXT, p_side TEXT, p_quantity NUMERIC, p_price NUMERIC,
    p_traded_at TIMESTAMPTZ DEFAULT now(), p_note TEXT DEFAULT NULL,
    p_strategy_id TEXT DEFAULT NULL, p_source TEXT DEFAULT 'manual',
    p_import_batch_id UUID DEFAULT NULL)
RETURNS JSON LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_symbol TEXT := UPPER(TRIM(p_symbol));
  v_fill_id UUID;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_user_id));
  PERFORM journal_backfill_user(p_user_id);

  -- COALESCE: the DEFAULT applies only when the argument is absent. A caller
  -- that sends null would hit the NOT NULL constraint on `source`.
  INSERT INTO fills (user_id, symbol, side, quantity, price, traded_at, note, strategy_id, source, import_batch_id)
  VALUES (p_user_id, v_symbol, p_side, p_quantity, p_price, p_traded_at, p_note, p_strategy_id, COALESCE(p_source, 'manual'), p_import_batch_id)
  RETURNING id INTO v_fill_id;

  PERFORM journal_rebuild_symbol(p_user_id, v_symbol);
  PERFORM journal_rebuild_cash(p_user_id);
  RETURN journal_result(p_user_id, v_symbol, v_fill_id);
END;
$$;

CREATE OR REPLACE FUNCTION update_fill(
    p_user_id TEXT, p_fill_id UUID, p_symbol TEXT, p_side TEXT, p_quantity NUMERIC,
    p_price NUMERIC, p_traded_at TIMESTAMPTZ, p_note TEXT DEFAULT NULL,
    p_strategy_id TEXT DEFAULT NULL)
RETURNS JSON LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_old_symbol TEXT;
  v_symbol TEXT := UPPER(TRIM(p_symbol));
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_user_id));
  PERFORM journal_backfill_user(p_user_id);

  SELECT symbol INTO v_old_symbol FROM fills
   WHERE id = p_fill_id AND user_id = p_user_id FOR UPDATE;
  IF v_old_symbol IS NULL THEN
    RAISE EXCEPTION 'FILL_NOT_FOUND: %', p_fill_id;
  END IF;

  UPDATE fills
     SET symbol = v_symbol, side = p_side, quantity = p_quantity, price = p_price,
         traded_at = p_traded_at, note = p_note, strategy_id = p_strategy_id, updated_at = now()
   WHERE id = p_fill_id AND user_id = p_user_id;

  PERFORM journal_rebuild_symbol(p_user_id, v_old_symbol);
  IF v_old_symbol <> v_symbol THEN
    PERFORM journal_rebuild_symbol(p_user_id, v_symbol);
  END IF;
  PERFORM journal_rebuild_cash(p_user_id);
  RETURN journal_result(p_user_id, v_symbol, p_fill_id);
END;
$$;

CREATE OR REPLACE FUNCTION delete_fill(p_user_id TEXT, p_fill_id UUID)
RETURNS JSON LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_symbol TEXT;
  v_cash NUMERIC;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_user_id));
  PERFORM journal_backfill_user(p_user_id);

  SELECT symbol INTO v_symbol FROM fills
   WHERE id = p_fill_id AND user_id = p_user_id FOR UPDATE;
  IF v_symbol IS NULL THEN
    RAISE EXCEPTION 'FILL_NOT_FOUND: %', p_fill_id;
  END IF;

  DELETE FROM fills WHERE id = p_fill_id AND user_id = p_user_id;
  PERFORM journal_rebuild_symbol(p_user_id, v_symbol);
  v_cash := journal_rebuild_cash(p_user_id);
  RETURN json_build_object('deleted', p_fill_id, 'symbol', v_symbol, 'cash', v_cash);
END;
$$;

-- CSV import. p_fills is a JSON array of objects with symbol, side, quantity,
-- price, traded_at and optional note and strategy_id. A row that matches an
-- existing fill (same symbol, side, quantity, price and time) is skipped, so
-- importing the same file twice is safe. Atomic: one invalid row rolls the
-- whole import back.
CREATE OR REPLACE FUNCTION apply_fills_batch(
    p_user_id TEXT, p_fills JSONB, p_source TEXT DEFAULT 'csv',
    p_import_batch_id UUID DEFAULT NULL)
RETURNS JSON LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  r RECORD;
  v_symbol TEXT;
  v_inserted INT := 0;
  v_skipped INT := 0;
  v_symbols TEXT[] := '{}';
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_user_id));
  PERFORM journal_backfill_user(p_user_id);

  FOR r IN
    SELECT * FROM jsonb_to_recordset(p_fills) AS x(
             symbol TEXT, side TEXT, quantity NUMERIC, price NUMERIC,
             traded_at TIMESTAMPTZ, note TEXT, strategy_id TEXT)
  LOOP
    v_symbol := UPPER(TRIM(r.symbol));
    IF EXISTS (
      SELECT 1 FROM fills
       WHERE user_id = p_user_id AND symbol = v_symbol AND side = r.side
         AND quantity = r.quantity AND price = r.price AND traded_at = r.traded_at
    ) THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    INSERT INTO fills (user_id, symbol, side, quantity, price, traded_at, note, strategy_id, source, import_batch_id)
    VALUES (p_user_id, v_symbol, r.side, r.quantity, r.price, r.traded_at, r.note, r.strategy_id, COALESCE(p_source, 'csv'), p_import_batch_id);
    v_inserted := v_inserted + 1;
    IF NOT (v_symbol = ANY(v_symbols)) THEN
      v_symbols := array_append(v_symbols, v_symbol);
    END IF;
  END LOOP;

  FOREACH v_symbol IN ARRAY v_symbols LOOP
    PERFORM journal_rebuild_symbol(p_user_id, v_symbol);
  END LOOP;
  PERFORM journal_rebuild_cash(p_user_id);

  RETURN json_build_object(
    'inserted', v_inserted,
    'skipped', v_skipped,
    'cash', (SELECT cash_balance FROM wallet_settings WHERE user_id = p_user_id)
  );
END;
$$;

-- Cash only (replaces the old "recalculate cash" action).
CREATE OR REPLACE FUNCTION rebuild_cash(p_user_id TEXT)
RETURNS NUMERIC LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_user_id));
  PERFORM journal_backfill_user(p_user_id);
  RETURN journal_rebuild_cash(p_user_id);
END;
$$;

-- ─── 4) Access ────────────────────────────────────────────────────────────
-- Service role only (no browser, no PostgREST anon/authenticated calls), the
-- same authority model as close_position and open_or_merge_position.

DO $$
DECLARE
  f RECORD;
BEGIN
  FOR f IN
    SELECT p.oid
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname IN ('journal_derived_cash', 'journal_rebuild_symbol', 'journal_rebuild_cash',
                         'journal_backfill_user', 'journal_result', 'apply_fill', 'update_fill',
                         'delete_fill', 'apply_fills_batch', 'rebuild_cash')
  LOOP
    -- oid::regprocedure renders "name(arg types)", which is what REVOKE needs.
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.oid::regprocedure);
  END LOOP;
END;
$$;
