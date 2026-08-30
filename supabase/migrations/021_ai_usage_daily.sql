-- Daily AI usage quotas (per user, per feature, per UTC day).
--
-- Backs the tier matrix `aiChat / aiFinancialAnalysis / aiPortfolioAnalysis /
-- aiNewsAnalysis` in packages/shared/src/tiers.ts. One row per
-- (user, day, feature); rows older than 7 days are opportunistically pruned
-- on each claim so the table stays tiny without a cron.
--
-- claim_ai_usage() is the ONLY writer. The increment is atomic via
-- INSERT ... ON CONFLICT DO UPDATE ... WHERE used < p_limit: concurrent
-- claims for the last remaining slot serialize on the row lock and exactly
-- one wins. When p_limit IS NULL (unlimited tier) the RPC skips counting
-- entirely and reports allowed/remaining=null (matches the tiers.ts wire
-- convention: null = unlimited).
--
-- SECURITY DEFINER + REVOKE from PUBLIC/anon/authenticated: only the
-- service-role key (supabaseAdmin) can invoke these, preventing direct
-- browser calls (same contract as 012_atomic_trades). RLS enabled with no
-- policies = deny-all for non-service roles (019 lockdown convention).
--
-- Day boundary: CURRENT_DATE evaluated in the database timezone (UTC on
-- Supabase), so quotas reset at 00:00 UTC. The app surfaces this as resetAt.

CREATE TABLE IF NOT EXISTS ai_usage_daily (
    user_id  TEXT        NOT NULL,
    day      DATE        NOT NULL,
    feature  TEXT        NOT NULL,
    used     INT         NOT NULL DEFAULT 0 CHECK (used >= 0),
    PRIMARY KEY (user_id, day, feature)
);

ALTER TABLE ai_usage_daily ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION claim_ai_usage(
    p_user_id TEXT,
    p_feature TEXT,
    p_limit   INT,           -- NULL = unlimited (no counting)
    p_day     DATE DEFAULT CURRENT_DATE
) RETURNS JSON AS $$
DECLARE
    v_used INT;
BEGIN
    -- Unlimited tier: don't touch the table at all.
    IF p_limit IS NULL THEN
        RETURN json_build_object('allowed', TRUE, 'used', 0, 'remaining', NULL, 'day', p_day);
    END IF;

    -- Opportunistic prune (best-effort; keeps the table at days x users x features).
    DELETE FROM ai_usage_daily WHERE day < p_day - INTERVAL '7 days';

    -- Atomic conditional increment. If the row is new → used=1 (allowed when
    -- p_limit >= 1). If existing → +1 only while used < p_limit; a lost race
    -- for the final slot returns no row → denied.
    INSERT INTO ai_usage_daily AS u (user_id, day, feature, used)
    VALUES (p_user_id, p_day, p_feature, 1)
    ON CONFLICT (user_id, day, feature)
    DO UPDATE SET used = u.used + 1
    WHERE u.used < p_limit
    RETURNING used INTO v_used;

    IF v_used IS NULL THEN
        -- Either the insert lost the final-slot race, or the row exists at
        -- limit. Read the authoritative count for the 429 payload.
        SELECT used INTO v_used FROM ai_usage_daily
        WHERE user_id = p_user_id AND day = p_day AND feature = p_feature;
        RETURN json_build_object(
            'allowed', FALSE,
            'used', COALESCE(v_used, p_limit),
            'remaining', 0,
            'day', p_day
        );
    END IF;

    RETURN json_build_object('allowed', TRUE, 'used', v_used, 'remaining', p_limit - v_used, 'day', p_day);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

REVOKE ALL ON FUNCTION claim_ai_usage(TEXT, TEXT, INT, DATE) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE ai_usage_daily FROM PUBLIC, anon, authenticated;
