-- AI structured-insight fields (LangChain upgrade, PR #72): persist the
-- sentiment (bullish|bearish|neutral) and confidence (0..1) that
-- structuredInsight() produces alongside the insight text, so cached reads
-- (and future notification badges) carry them without an LLM re-run.
-- Nullable by design — legacy rows and the plain-text fallback path have none.
ALTER TABLE ai_insights ADD COLUMN sentiment TEXT;
ALTER TABLE ai_insights ADD COLUMN confidence REAL;
