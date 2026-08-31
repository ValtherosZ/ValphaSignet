-- Per-user AI spend ledger + short-window rate limiting.
--
-- ai_user_usage: cumulative lifetime ledger, one row per (user, feature).
--   cost_usd accumulates per-token spend (0.000000 while the served model is
--   free) and is compared against the tier budget (aiBudgetThb in
--   packages/shared/src/tiers.ts, converted USD via THB_PER_USD) before each
--   stream. Tokens are REAL values from the provider's usage metadata.
--
-- ai_rate_windows: per-minute burst throttle buckets. One row per
-- (user, feature, window); windows older than 1 hour are pruned on write.
--
-- record_ai_usage(): atomic ledger increment (upsert).
-- claim_rate(): atomic conditional increment — concurrent claims for the last
--   slot of a window serialize on the row lock; a lost claim returns denied +
--   the seconds left in the window.
--
-- SECURITY DEFINER + REVOKE: service-role only (same contract as
-- 012_atomic_trades / 021_ai_usage_daily). RLS enabled, no policies.

CREATE TABLE IF NOT EXISTS ai_user_usage (
    user_id           TEXT        NOT NULL,
    feature           TEXT        NOT NULL,
    messages          INT         NOT NULL DEFAULT 0 CHECK (messages >= 0),
    prompt_tokens     BIGINT      NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
    completion_tokens BIGINT      NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
    cost_usd          NUMERIC(12,6) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
    last_used_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, feature)
);

ALTER TABLE ai_user_usage ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS ai_rate_windows (
    user_id      TEXT        NOT NULL,
    feature      TEXT        NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    count        INT         NOT NULL DEFAULT 0 CHECK (count >= 0),
    PRIMARY KEY (user_id, feature, window_start)
);

ALTER TABLE ai_rate_windows ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION record_ai_usage(
    p_user_id           TEXT,
    p_feature           TEXT,
    p_prompt_tokens     INT,
    p_completion_tokens INT,
    p_cost_usd          NUMERIC DEFAULT 0
) RETURNS VOID AS $$
BEGIN
    INSERT INTO ai_user_usage AS u (user_id, feature, messages, prompt_tokens, completion_tokens, cost_usd, last_used_at)
    VALUES (p_user_id, p_feature, 1, p_prompt_tokens, p_completion_tokens, p_cost_usd, now())
    ON CONFLICT (user_id, feature)
    DO UPDATE SET
        messages          = u.messages + 1,
        prompt_tokens     = u.prompt_tokens + p_prompt_tokens,
        completion_tokens = u.completion_tokens + p_completion_tokens,
        cost_usd          = u.cost_usd + p_cost_usd,
        last_used_at      = now();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION ai_budget_status(
    p_user_id    TEXT,
    p_budget_usd NUMERIC   -- NULL = unlimited tier
) RETURNS JSON AS $$
DECLARE
    v_spent NUMERIC;
BEGIN
    IF p_budget_usd IS NULL THEN
        RETURN json_build_object('costUsd', 0, 'exceeded', FALSE, 'unlimited', TRUE);
    END IF;
    SELECT COALESCE(SUM(cost_usd), 0) INTO v_spent
      FROM ai_user_usage
     WHERE user_id = p_user_id;
    RETURN json_build_object(
        'costUsd',  v_spent,
        'exceeded', v_spent >= p_budget_usd,
        'unlimited', FALSE
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION claim_rate(
    p_user_id        TEXT,
    p_feature        TEXT,
    p_limit          INT,      -- NULL = unlimited
    p_window_seconds INT DEFAULT 60
) RETURNS JSON AS $$
DECLARE
    v_window_start TIMESTAMPTZ;
    v_count        INT;
BEGIN
    IF p_limit IS NULL THEN
        RETURN json_build_object('allowed', TRUE, 'count', 0, 'retryAfterSec', 0);
    END IF;

    v_window_start := to_timestamp(
        floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds
    );

    -- Prune buckets older than an hour (table stays tiny without a cron).
    DELETE FROM ai_rate_windows WHERE window_start < now() - INTERVAL '1 hour';

    INSERT INTO ai_rate_windows AS r (user_id, feature, window_start, count)
    VALUES (p_user_id, p_feature, v_window_start, 1)
    ON CONFLICT (user_id, feature, window_start)
    DO UPDATE SET count = r.count + 1
    WHERE r.count < p_limit
    RETURNING count INTO v_count;

    IF v_count IS NULL THEN
        RETURN json_build_object(
            'allowed',       FALSE,
            'count',         p_limit,
            'retryAfterSec', p_window_seconds - (extract(epoch FROM now()) - extract(epoch FROM v_window_start))::INT
        );
    END IF;

    RETURN json_build_object('allowed', TRUE, 'count', v_count, 'retryAfterSec', 0);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

REVOKE ALL ON FUNCTION record_ai_usage(TEXT, TEXT, INT, INT, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION ai_budget_status(TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION claim_rate(TEXT, TEXT, INT, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE ai_user_usage FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE ai_rate_windows FROM PUBLIC, anon, authenticated;
