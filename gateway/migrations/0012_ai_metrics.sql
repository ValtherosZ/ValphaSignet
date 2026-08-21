-- AI pipeline metrics (INFRA-8): daily counters for the LangChain structured
-- path vs. legacy-fallback path. A rising fallback ratio means free-tier
-- tool-calling is degrading — surfaced via threshold logs (wrangler tail /
-- future observability layer) instead of the degradation staying silent.
CREATE TABLE IF NOT EXISTS ai_metrics (
    key   TEXT NOT NULL, -- 'structured_ok' | 'structured_fallback' | 'structured_dead'
    day   TEXT NOT NULL, -- UTC YYYY-MM-DD
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (key, day)
);
