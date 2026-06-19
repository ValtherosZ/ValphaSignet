# gateway-service (Go)

The ValphaSignet Go backend. Acts as the sole Finnhub gateway for the TanStack
Start frontend: it proxies Finnhub **REST**, maintains the upstream Finnhub
**WebSocket** and fans clean trade payloads to browsers, and serves the
**HTMX** portfolio-stats fragment. The Finnhub API key never reaches the client.

## Architecture

```
Browser (Vercel/HTMX)
  │  GET /api/quote /candle /metric/news   ─┐
  │  WS  /ws  {action:subscribe,symbol}     ├── gateway-service (this)
  │  GET /api/portfolio-stats (Bearer JWT) ─┘     │
                                                  ├── REST  → https://finnhub.io/api/v1
                                                  ├── WS    → wss://ws.finnhub.io (1 conn/instance)
                                                  └── Supabase (assets, cached_quotes, wallet_settings)
```

- **REST proxy** (`/api/*`): typed, cached responses; key server-side.
- **WS hub** (`/ws`): one upstream Finnhub socket per instance; refcounted symbol
  subscriptions; broadcasts `{"type":"trade","symbol":..,"data":[{s,p,t,v}]}`.
  On Cloud Run, the client reconnects before the 60-min request cap.
- **HTMX** (`/api/portfolio-stats`): verifies the Clerk session JWT (JWKS),
  reads Supabase, returns an inline-styled HTML fragment for `hx-swap`.

## JSON contract

| Method | Path | Notes |
|---|---|---|
| GET | `/healthz` | `{status:"ok"}` (DB ping) |
| GET | `/api/quote?symbol=AAPL` | cleaned `Quote` |
| GET | `/api/candle?symbol=AAPL&resolution=D&days=30` | `CandleSeries` (`from`/`to` unix also accepted) |
| GET | `/api/metric?symbol=AAPL` | `Fundamentals` (ROE/margins/P/E/EPS/…) |
| GET | `/api/news?symbol=AAPL&limit=20` | `NewsItem[]` (omit symbol → general market) |
| GET | `/api/portfolio-stats` | HTML fragment (Bearer Clerk JWT) |
| GET | `/ws` | WebSocket upgrade |

## Run locally

```bash
cd go-services/gateway-service
cp .env.example .env   # fill FINNHUB_API_KEY, DATABASE_URL, CLERK_JWKS_URL
go mod tidy            # first run only (generates go.sum)
go run ./cmd/server    # http://localhost:8788
```

Quick checks:
```bash
curl 'http://localhost:8788/api/quote?symbol=AAPL'
# /ws requires a WS client (see frontend useFinnhubSocket).
```

## Deploy (Cloud Run)

Cloud Run natively supports WebSockets; `--timeout=3600` lets the fan-out leg
run up to an hour (clients reconnect as a safety net). Cloud Build runs the
`Dockerfile` and `GOFLAGS=-mod=mod` generates `go.sum` at build time.

```bash
gcloud run deploy gateway-service \
  --source . \
  --region asia-southeast1 \
  --allow-unauthenticated \
  --timeout=3600 \
  --concurrency=80 \
  --set-env-vars "APP_ENV=production,CORS_ORIGIN=https://<your-app>.vercel.app" \
  --set-secrets "FINNHUB_API_KEY=finnhub-key:latest,DATABASE_URL=supabase-db:latest,CLERK_JWKS_URL=clerk-jwks:latest"
```

Or commit-and-push with the trigger: `go-services/gateway-service/cloudbuild.yaml`.

## Wire the frontend

Set `VITE_GO_API_URL=https://gateway-service-<hash>-as.a.run.app` on Vercel and
redeploy. The TanStack client (`src/lib/go-api.ts`), the WS hook
(`useFinnhubSocket`), and the HTMX portfolio-stats placeholders all read it.

## Files

```
cmd/server/main.go            entrypoint + graceful shutdown + hub start
internal/config/config.go     env loading + validation
internal/domain/types.go      DTO contract (Go ↔ TS, no any)
internal/finnhub/client.go    typed, cached REST client
internal/finnhub/hub.go       upstream WS lifecycle + trade fan-out
internal/finnhub/client.go    per-frontend WS read/write pumps
internal/store/pg.go          Supabase portfolio aggregate
internal/httpx/server.go      chi router + CORS + App wiring
internal/httpx/middleware.go   Clerk JWKS auth
internal/httpx/handlers.go     REST proxy + healthz
internal/httpx/portfolio.go    HTMX portfolio-stats fragment
internal/httpx/ws.go          /ws upgrade
internal/httpx/respond.go     JSON/HTML helpers
Dockerfile, cloudbuild.yaml    deployment
```
