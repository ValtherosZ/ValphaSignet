# ValphaSignet Engine

> ## ⚠️ DECOMMISSIONED
>
> This Rust crate is **no longer built or deployed**. It was superseded by the
> TypeScript **Cloudflare Worker gateway** (`gateway/`), which now owns all
> market-data fan-out (quotes, candles, news, warm) with L1/L2/L3 tiered
> reads, Clerk JWT auth, and the Finnhub budget gate.
>
> The Vercel wiring has been removed:
> - `api/engine.rs` no longer exists (the root `api/` holds only `ssr.js`).
> - The `vercel.json` `/engine` rewrite is gone (and is incompatible with
>   `"framework": "sveltekit"` anyway — see the top-level `AGENTS.md` gotchas).
> - `@vercel/rust` was dropped from the dependencies.
>
> The crate is kept for historical reference only. **Do not add routes here —
> implement them in `gateway/`.**

Historically, this was an internal **Rust + Axum** microservice for heavy
financial compute and market-data access, built as a library crate that was
once wired into a Vercel Serverless Function. That wiring is gone (see above).

> The engine moved off a long-running self-hosted box onto Vercel
> Serverless. As a result the old `main.rs` binary, axum-server TLS, and the
> `/ws/market-data` **WebSocket** endpoint were removed — Lambda cannot hold
> persistent sessions. Real-time streaming is handled upstream of the
> engine.

## Market-data gateway migration (in progress)

Market-data fan-out (quotes, candles, news, warm) is moving off this Vercel
Lambda engine onto a **TypeScript Cloudflare Worker** edge gateway
(`gateway/`). The Worker owns Cache API (L1) → D1 (L2) → Finnhub (L3,
Durable-Object-gated) tiered reads + write-through, Clerk RS256 JWT auth
(browser-direct) + `INTERNAL_API_SECRET` (BFF/cron), a global Finnhub budget
gate (concurrency semaphore + token bucket), and pre-open warm via Cloudflare
Cron Triggers.

Rollout state:
- ✅ Worker deployed (`valphasignet-gateway`); D1 + DO + cron live.
- ✅ Client (`src/lib/engine-fetch.ts`) targets `${VITE_WORKER_URL}/quotes/batch`
  when set — this is the production path (`VITE_WORKER_URL` is set in prod).
- ❌ **This engine is no longer the fallback.** The `/engine` rewrite and BFF
  `/api/quotes` engine path were removed once the Worker was confirmed serving
  real traffic. The engine crate is decommissioned (see banner at top).

See `wrangler.jsonc` and `gateway/` for the gateway.

## Architectural contract (holds on every code path)

1. This service is **INTERNAL** — it never authenticates end users. The
   SvelteKit BFF validates the Clerk JWT and forwards typed requests.
2. The SvelteKit BFF is the **only** caller of `/quotes`, `/candles`,
   `/admin`, and `/cron` routes (bearer-token gated).

## Routing on Vercel (historical)

Historically, `vercel.json` rewrote `/engine/(.*) -> /api/engine`, and the
serverless entry nested the engine router under `/engine` so the live surface
was e.g. `/engine/quotes/batch`. **That rewrite no longer exists** — it was
removed when the engine was decommissioned (and `vercel.json` `rewrites` is
incompatible with `"framework": "sveltekit"`; see the top-level `AGENTS.md`
gotchas). This section is retained for reference only.

## Run

```bash
# 1. Rust toolchain (one time; repo pins the version via rust-toolchain.toml).
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

# 2. There is no standalone binary -- the engine is a library crate. Run the
#    unit tests to validate the compute/cache/HTTP layers locally:
cargo test

# 3. Run the function locally the way Vercel serves it (HTTP via the
#    platform edge, no in-binary TLS):
cp .env.example .env   # then fill FINNHUB_API_KEY, DATABASE_URL, secrets
vercel dev
```

TLS is terminated at the platform edge; the binary does no TLS.

## Endpoints

| Method | Path                       | Purpose                                  | Auth                       |
|--------|----------------------------|------------------------------------------|----------------------------|
| GET    | `/healthz`                 | Liveness                                 | none                       |
| GET    | `/readyz`                  | Readiness (upstream reachability)        | none                       |
| POST   | `/api/portfolio-stats`     | Heavy portfolio aggregation (JSON body)  | none (Phase 3 will add)    |
| GET    | `/quotes/batch?symbols=`   | Read-through batch quote (L1->L2->L3)    | `INTERNAL_API_SECRET`      |
| GET    | `/candles/{symbol}`        | Historical OHLCV (`resolution`,`from`,`to`) | `INTERNAL_API_SECRET`   |
| POST   | `/admin/refresh`           | Operator cache refresh (force, ignores market hours) | `INTERNAL_API_SECRET` |
| POST   | `/cron/warm`               | Market-hours-gated cache warm            | `CRON_SECRET`              |

Auth is HMAC-SHA256 bearer compared with `subtle::ConstantTimeEq` (see
`src/auth.rs`). Quotas: `/quotes/batch` is capped at **50 symbols** per call.

## Error contract

All errors return a unified JSON envelope:

```json
{ "error": { "code": "BAD_REQUEST", "message": "invalid request: field `positions`" } }
```

Stable codes and their HTTP status:

| Code                  | HTTP                          |
|-----------------------|-------------------------------|
| `BAD_REQUEST`         | 400                           |
| `SYMBOL_NOT_FOUND`    | 404                           |
| `UPSTREAM_TIMEOUT`    | 504 Gateway Timeout           |
| `SERVICE_UNAVAILABLE` | 503                           |
| `ENGINE_CONFIG`       | 500                           |
| `INTERNAL`            | 500                           |

Internal/Config failures never leak specifics -- only the safe generic
message is sent to the client; full diagnostics are logged server-side at
`WARN`.

## Layout

```
src/
├── lib.rs          # crate root; crypto provider + tracing init
├── config.rs       # env-driven Settings
├── state.rs        # AppState (pooled client, cache, db, finnhub)
├── error.rs        # EngineError (thiserror) + IntoResponse
├── domain.rs       # DTOs (authoritative BFF <-> Rust contract)
├── auth.rs         # bearer-secret middleware (HMAC + constant-time cmp)
├── cache.rs        # moka L1 cache (market-hours-aware TTL)
├── db.rs           # Postgres read/write for cached_quotes
├── market_hours.rs # NYSE open/close gating
├── sources/
│   ├── mod.rs
│   └── finnhub.rs  # Finnhub /quote, /candle, /news
└── routes/
    ├── mod.rs       # router wiring + per-audience auth layers
    ├── health.rs    # /healthz /readyz
    ├── portfolio.rs # /api/portfolio-stats
    ├── quotes.rs    # /quotes/batch
    ├── candles.rs   # /candles/{symbol}
    ├── cron.rs      # /cron/warm
    └── admin.rs     # /admin/refresh
```
