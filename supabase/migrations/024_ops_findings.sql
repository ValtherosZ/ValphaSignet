-- 024: ops_findings — persisted investigation notes (ops/relability log).
--
-- Structured record of incident/debug investigations (e.g. the 2026-09-25
-- "dashboard live prices frozen" case) so findings, evidence and follow-ups
-- survive beyond chat sessions. Written server-side via the service role
-- only; there is no user-facing surface and no client writes.
--
-- Idempotent; RLS follows the 019 deny-anon model (service key bypasses RLS).
-- Applied live via the SQL editor 2026-09-25 — this file mirrors intent.

CREATE TABLE IF NOT EXISTS ops_findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  investigation text NOT NULL,
  subject text NOT NULL,
  status text NOT NULL CHECK (status IN ('open', 'in_progress', 'verified', 'resolved', 'cancelled')),
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'low', 'medium', 'high')),
  summary text NOT NULL,
  details jsonb
);

CREATE INDEX IF NOT EXISTS ops_findings_investigation_idx ON ops_findings (investigation, created_at DESC);

ALTER TABLE ops_findings ENABLE ROW LEVEL SECURITY;

-- No policies: service-role-only access (same posture as the D1 warm_runs ledger).
