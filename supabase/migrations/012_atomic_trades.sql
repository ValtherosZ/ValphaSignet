-- Atomic trade operations — close_position + open_or_merge_position.
--
-- These RPCs wrap the multi-step financial operations (insert closed_trade +
-- delete asset + credit cash; check buying power + add/merge + deduct cash)
-- in a single Postgres transaction. If any step fails, the whole operation
-- rolls back — no orphaned rows or missing cash adjustments.
--
-- The application code calls these via supabaseAdmin.rpc(...) with a graceful
-- fallback to the old multi-step path if the functions don't exist yet
-- (migration not applied). Apply this migration BEFORE deploying the code
-- that calls them for the full atomicity benefit.
--
-- SECURITY DEFINER + REVOKE from PUBLIC/anon/authenticated: only the
-- service-role key (supabaseAdmin) can invoke these, preventing direct
-- browser calls.

-- ─── close_position ──────────────────────────────────────────
-- Atomically: insert closed_trade → delete asset → credit cash.
-- Returns the closed_trade row as JSON (matches the old closeAsset return).

CREATE OR REPLACE FUNCTION close_position(
    p_asset_id TEXT,
    p_exit_price NUMERIC,
    p_user_id TEXT
) RETURNS JSON AS $$
DECLARE
    v_symbol TEXT;
    v_average_cost NUMERIC;
    v_quantity NUMERIC;
    v_strategy_id TEXT;
    v_pnl NUMERIC;
    v_pnl_percent NUMERIC;
    v_trade closed_trades%ROWTYPE;
BEGIN
    -- Lock + read the asset row (prevents concurrent closes).
    SELECT symbol, average_cost, quantity, strategy_id
      INTO v_symbol, v_average_cost, v_quantity, v_strategy_id
      FROM assets
     WHERE id = p_asset_id AND user_id = p_user_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Asset not found';
    END IF;

    v_pnl := (p_exit_price - v_average_cost) * v_quantity;
    v_pnl_percent := CASE WHEN v_average_cost > 0
        THEN ((p_exit_price - v_average_cost) / v_average_cost) * 100
        ELSE 0 END;

    -- Insert the closed-trade record.
    INSERT INTO closed_trades (user_id, asset_id, symbol, strategy_id, entry_price, exit_price, quantity, pnl, pnl_percent)
    VALUES (p_user_id, p_asset_id, v_symbol, v_strategy_id, v_average_cost, p_exit_price, v_quantity, v_pnl, v_pnl_percent)
    RETURNING * INTO v_trade;

    -- Delete the asset (not is_active=false — avoids UNIQUE constraint collision on re-open).
    DELETE FROM assets WHERE id = p_asset_id AND user_id = p_user_id;

    -- Credit the full sale proceeds to cash.
    INSERT INTO wallet_settings (user_id, cash_balance, currency)
    VALUES (p_user_id, p_exit_price * v_quantity, 'USD')
    ON CONFLICT (user_id) DO UPDATE
    SET cash_balance = wallet_settings.cash_balance + (p_exit_price * v_quantity);

    RETURN row_to_json(v_trade);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ─── open_or_merge_position ──────────────────────────────────
-- Atomically: check buying power → add or merge position → deduct cash.
-- Returns the resulting asset row as JSON.
-- Raises 'Insufficient buying power' if the wallet can't cover the cost.

CREATE OR REPLACE FUNCTION open_or_merge_position(
    p_symbol TEXT,
    p_quantity NUMERIC,
    p_average_cost NUMERIC,
    p_name TEXT,
    p_user_id TEXT
) RETURNS JSON AS $$
DECLARE
    v_cost NUMERIC := p_quantity * p_average_cost;
    v_cash_balance NUMERIC;
    v_existing assets%ROWTYPE;
    v_result assets%ROWTYPE;
    v_total_qty NUMERIC;
    v_total_cost NUMERIC;
BEGIN
    -- Lock + read the wallet (buying-power check + prevents concurrent buys).
    SELECT cash_balance INTO v_cash_balance FROM wallet_settings WHERE user_id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'No wallet found';
    END IF;
    IF v_cash_balance < v_cost THEN
        RAISE EXCEPTION 'Insufficient buying power';
    END IF;

    -- Lock + check for an existing position to merge.
    SELECT * INTO v_existing FROM assets
     WHERE user_id = p_user_id AND symbol = UPPER(p_symbol) AND is_active = true
     FOR UPDATE;

    IF FOUND THEN
        -- Merge: weighted-average cost.
        v_total_qty   := v_existing.quantity + p_quantity;
        v_total_cost  := v_existing.average_cost * v_existing.quantity + p_average_cost * p_quantity;
        UPDATE assets SET
            quantity = v_total_qty,
            average_cost = v_total_cost / v_total_qty
        WHERE id = v_existing.id
        RETURNING * INTO v_result;
    ELSE
        -- New position.
        INSERT INTO assets (user_id, symbol, name, quantity, average_cost, asset_type, is_active)
        VALUES (p_user_id, UPPER(p_symbol), COALESCE(p_name, UPPER(p_symbol)), p_quantity, p_average_cost, 'stock', true)
        RETURNING * INTO v_result;
    END IF;

    -- Deduct the cost from cash.
    UPDATE wallet_settings SET cash_balance = cash_balance - v_cost WHERE user_id = p_user_id;

    RETURN row_to_json(v_result);
END;
$$ LANGUAGE plpgsql;

-- Restrict execution to the service role only (no anon/authenticated/browser calls).
REVOKE ALL ON FUNCTION close_position(TEXT, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION open_or_merge_position(TEXT, NUMERIC, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
