# RSI Service (Go)

Isolated microservice that computes **Wilder RSI** for a stock symbol and powers the
`RsiCard` on the stock detail page. Strictly additive — it does **not** touch any
existing Node/TanStack API routes or database tables.

## Architecture

```
TanStack FE  --(Bearer <Clerk JWT>)-->  GET /api/rsi?symbol=&period=
                                            |
                    +-----------------------+----------------------+
                    |                                              |
            verify JWT (JWKS)                            fetch daily closes
            -> user id (sub)                             (Finnhub /stock/candle)
                    |                                              |
                    +---- rsi_cache (Supabase, user-scoped) ------+
                          compute Wilder RSI, upsert, respond
```

- **Auth:** verifies the Clerk session JWT via JWKS (`CLERK_JWKS_URL`), optional `iss` check (`CLERK_ISSUER`). The user id is the JWT `sub`.
- **Data:** daily closes from Finnhub (reuse `FINNHUB_API_KEY`).
- **Cache:** `rsi_cache` table (migration `009`), user-scoped, TTL `RSI_CACHE_TTL`. Writes use the Supabase `postgres`/service-role connection (RLS bypassed; anon denied), matching the existing Node pattern.

## JSON contract (`GET /api/rsi?symbol=AAPL&period=14`)

```json
{
  "symbol": "AAPL",
  "period": 14,
  "value": 62.31,
  "signal": "neutral",
  "updated_at": "2026-06-17T10:00:00Z",
  "series": [{ "date": "2026-06-16", "close": 187.4, "rsi": 62.31 }]
}
```

`signal`: `overbought` (>=70) | `oversold` (<=30) | `neutral`.

Errors return `{ "error": "..." }` with HTTP `400` / `401` / `502` / `500`.

## Run locally

```bash
cd go-services/rsi-service
cp .env.example .env   # then fill values
go mod tidy            # first time only
go run ./cmd/server    # http://localhost:8787
```

Quick check (valid JWT required for `/api/rsi`; healthz is open):

```bash
curl http://localhost:8787/healthz
```

## Deploy (Google Cloud Run)

Cloud Run runs the existing `Dockerfile`, gives an HTTPS URL, and scales to zero
(stays within the Always-Free tier for a low-traffic endpoint → ~$0/mo).
Cloud Run injects `PORT` automatically; the app already reads it (`config.go`),
so no port change is needed.

### One-time setup

```bash
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com

# Put the 3 required secrets + CORS into Secret Manager:
echo -n "postgresql://..."          | gcloud secrets create rsi-db       --data-file=-
echo -n "https://.../jwks.json"     | gcloud secrets create rsi-jwks     --data-file=-
echo -n "YOUR_FINNHUB_KEY"          | gcloud secrets create rsi-finnhub  --data-file=-
```

### Deploy (build from source via Cloud Build)

```bash
cd go-services/rsi-service
gcloud run deploy rsi-service \
  --source . \
  --region asia-southeast1 \
  --allow-unauthenticated \
  --set-env-vars "APP_ENV=production,CORS_ORIGIN=https://<your-app>.vercel.app" \
  --set-secrets "DATABASE_URL=rsi-db:latest,CLERK_JWKS_URL=rsi-jwks:latest,FINNHUB_API_KEY=rsi-finnhub:latest"
```

Cloud Run prints the service URL, e.g.
`https://rsi-service-<hash>-as.a.run.app`.

### Auto-deploy on push (optional)

Connect the repo in **Cloud Build → Triggers**, point it at
`go-services/rsi-service/cloudbuild.yaml`, and every push to `main` rebuilds and
deploys a new revision.

### Wire the frontend

Set `VITE_GO_API_URL=https://rsi-service-<hash>-as.a.run.app` on Vercel and redeploy.

## Files

```
cmd/server/main.go            entrypoint + graceful shutdown
internal/config/config.go     env loading + validation
internal/domain/rsi.go        Wilder RSI + JSON structs (authoritative contract)
internal/market/finnhub.go    daily closes provider
internal/store/pg.go          rsi_cache read/upsert (pgx)
internal/httpx/middleware.go   Clerk JWT (JWKS) auth middleware
internal/httpx/handlers.go    GET /api/rsi, /healthz
internal/httpx/server.go      chi router + CORS
internal/httpx/respond.go     JSON helper
Dockerfile, cloudbuild.yaml     deployment (Cloud Run)
```
