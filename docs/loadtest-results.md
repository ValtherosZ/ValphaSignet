# Load Test Results — Launch Capacity Validation

Tool: `scripts/loadtest.mjs` (zero-dependency Node; staged ramp 5 → 20 → 50
virtual users, 2 min per stage, ~1s think time per VU). Read-only GET traffic
only — no alert/LINE/email endpoints touched.

## Run 1 — Vercel SSR (public landing) — 2026-10-15 ~06:20 UTC ✅ PASS

Target: `GET https://www.valphasignet.xyz/` (unauthenticated SSR — the
traffic launch actually receives).

| Stage | Reqs | rps | p50 | p95 | p99 | Errors | 429 |
|-------|------|-----|-----|-----|-----|--------|-----|
| 5 VU | 521 | 4.3 | 127 ms | 286 ms | 568 ms | 0 | 0 |
| 20 VU | 2,035 | 16.8 | 156 ms | 338 ms | 493 ms | 0 | 0 |
| 50 VU | 4,845 | 39.9 | 214 ms | 454 ms | 785 ms | 0 | 0 |
| **Total** | **7,401** | | | | | **0** | **0** |

Server-side (Vercel runtime logs, 30-min retention window): **zero error
lines** during the test.

Interpretation:

- The Vercel Hobby tier sustains ~40 rps of SSR with sub-500 ms p95 — several
  orders of magnitude above launch-day landing traffic.
- Graceful degradation 5 → 50 VUs (p50 127 → 214 ms); no cold-start cliffs
  observed (keep-warm ping now on its 5-min exclusive slot).
- **Vercel is not the launch bottleneck** — consistent with the capacity model
  (`email quota` remains the binding constraint).

## Run 2 — Worker `GET /quotes/batch` (authed) — PENDING

The hottest authenticated path (every active user polls ~60s). Requires
`INTERNAL_API_SECRET`:

```bash
INTERNAL_API_SECRET=<secret> node scripts/loadtest.mjs worker
```

Run during US market-closed hours so quotes serve from D1 (L2) and the
Finnhub budget is untouched. Pass criteria: p95 < 200 ms, no rate-limit 429s,
zero `Exceeded CPU Limit` outcomes in a concurrent `wrangler tail`, warm
heartbeat (`warm_runs`) uninterrupted throughout.

Record results here once run.
