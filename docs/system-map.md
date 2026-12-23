# ValphaSignet system map

This is the current runtime and deployment map. It describes ownership and
request boundaries; it is not a product or visual-design specification.

## Runtime topology

```text
Browser
  ├─ SvelteKit pages and BFF routes ───────────────► Vercel app
  └─ hot, user-authenticated reads ────────────────► Cloudflare Worker
                                                        ├─ Cache API (L1)
                                                        ├─ D1 (L2)
                                                        ├─ Finnhub / Yahoo (L3)
                                                        ├─ Durable Objects (budgets/streams)
                                                        └─ Supabase REST (user-scoped reads)

Vercel cron ─► SvelteKit `/api/cron/*` ─► Worker (internal secret)
Cloudflare cron ────────────────────────► Worker scheduled handler
Vercel app ─────────────────────────────► Supabase PostgreSQL / Stripe / providers
```

## Runtime ownership

| Runtime | Source of truth | Owns | Trust boundary |
| --- | --- | --- | --- |
| SvelteKit app | `src/`, `svelte.config.js` | Pages, SSR, BFF/API routes, authenticated layout, writes and provider fallbacks | Vercel server runtime; server secrets stay in Vercel env |
| Edge gateway | `gateway/src/`, `wrangler.jsonc` | Hot market-data reads, edge caching, user-scoped notification/watchlist reads, Worker cron jobs | Cloudflare Worker; browser uses Clerk JWT, BFF/cron uses `INTERNAL_API_SECRET` |
| Supabase | `supabase/migrations/` | PostgreSQL user, portfolio, trade, alert, notification and subscription data | Service-role access is server-side only |
| Marketing landing | `marketing/`, `marketing/vercel.json` | Secondary static Astro marketing surface and pricing presentation | Separate static Vercel project; no authenticated app data. The PRIMARY landing is the in-app SvelteKit route `/` (`src/routes/+page.svelte` + `src/lib/components/marketing/`, English only, dark/light toggle) |
| Mobile scaffold | `mobile/` | Reserved ReactLynx/Rspeedy client surface | Not built or deployed |

The Rust runtime and historical Vercel SSR shim were removed in the runtime
cleanup PR. `src/lib/engine-fetch.ts` is still a live browser helper, despite
its legacy filename and export names; it calls the Worker and is retained for
compatibility in this cleanup.

## Request and route ownership

### Browser pages

- Public: `/`, `/login`, `/signup`.
- Authenticated `(app)` layout: `/dashboard`, `/wallet`, `/analytics`,
  `/watchlist`, `/trade-history`, `/alerts`, `/calendar`, `/calculator`,
  `/news`, `/notifications`, `/settings`, `/pricing`, `/account-balance`,
  `/monitor`, and `/stock/:symbol`.
- The `(app)` server layout redirects unauthenticated users to `/login`.

### SvelteKit BFF/API

`src/routes/api/` owns cookie-authenticated application reads and writes,
provider integrations, Stripe webhooks, scheduled Vercel jobs, and operator
actions. The important groups are:

- `/api/assets`, `/api/trades`, `/api/equity`, `/api/alert-rules`,
  `/api/watchlist`, `/api/notifications`, `/api/subscription`: app data and
  mutations.
- `/api/finnhub/*`, `/api/fmp/*`, `/api/fred/*`, `/api/sec/*`, `/api/yf/*`,
  `/api/market-news`, `/api/fundamentals`, `/api/screener`: server-side data
  integrations and fallbacks.
- `/api/cron/*`: Vercel-scheduled digest, alert, warm, news and market jobs.
- `/api/warm/trigger`: authenticated operator refresh proxy to the Worker.
- `/api/admin/fix-entry-prices`: one-time operator migration endpoint; there is
  no `/admin` page or broad `/admin/*` rewrite.

### Cloudflare Worker

Browser-direct, Clerk-JWT-authenticated reads:

`/quotes/batch`, `/candles/:symbol`, `/history/:symbol`, `/news`,
`/news/:symbol`, `/sectors`, `/economic-calendar`, `/daily-insight`,
`/logoid/:symbol` (stocks: TradingView scanner → CDN SVG; crypto: curated
map → self-hosted `/crypto-logos/*.svg` under the app origin),
`/earnings-insight`, `/notifications`, `/watchlist`, and
the `/ws/quotes` stream.

Internal-secret routes:

`/cron/warm`, `/cron/alert-check`, and `/admin/refresh`. Public signature- or
token-verified exceptions include `/clerk-api/*`, `/stripe/webhook`,
`/auth/token`, and the WebSocket handshake path.

## Data paths

### Hot quotes and market reads

1. The browser obtains a Clerk session/app token and calls
   `VITE_WORKER_URL` directly for low-latency reads.
2. The Worker checks the Cache API (L1), then D1 `cached_quotes` (L2), then
   Finnhub for stocks or Yahoo for crypto/history (L3).
3. Successful provider reads write through to L1 and D1 asynchronously.
4. `FinnhubBudgetDO` coordinates the global provider budget; the stream
   Durable Object owns live quote fan-out where enabled.

### Server-side reads and writes

SvelteKit server code calls the Worker with `INTERNAL_API_SECRET` for BFF and
cron paths. Portfolio, trade, alert, notification, and subscription writes
remain in the SvelteKit/Supabase or Worker/Stripe paths that own them; the
browser should not receive service-role or provider credentials.

### Scheduled work

- Vercel schedules are declared in `vercel.json` and invoke `/api/cron/*`.
- Cloudflare schedules are declared in `wrangler.jsonc`: pre-open warming and
  the every-minute warm/alert pipeline, with periodic history, price-recording,
  economic-check, and D1 housekeeping jobs inside the scheduled handler.
- The Worker also performs throttled demand-warm on incoming traffic so stale
  cache state can recover when a platform cron is delayed.

## Authentication and secrets

- Browser → Worker: Clerk RS256 JWT in `Authorization: Bearer`.
- SvelteKit BFF/cron → Worker: `INTERNAL_API_SECRET` bearer.
- SvelteKit → Supabase: server-side service-role key; browser uses the normal
  client/anon path where applicable.
- Provider, Stripe, Resend, LINE, OpenRouter and Clerk server credentials stay
  in Vercel or Wrangler secrets. `VITE_WORKER_URL` is the only gateway URL
  intentionally exposed to browser code.

## Deployment map

| Deployable | Config | Command / trigger | Production role |
| --- | --- | --- | --- |
| SvelteKit app | `svelte.config.js`, `vercel.json` | Push to `main` → Vercel | Main application and BFF |
| Marketing landing | `marketing/astro.config.mjs`, `marketing/vercel.json` | Marketing project deploy / PR preview | Static public marketing surface |
| Cloudflare Worker | `wrangler.jsonc` | `npx wrangler deploy` | Edge gateway, D1, KV, Durable Objects and cron |
| Supabase schema | `supabase/migrations/` | Supabase migration workflow | PostgreSQL data model |

The marketing landing is intentionally a separate Astro/Vercel deployable
surface. It is not an implicit rewrite of the SvelteKit app and does not share
its authenticated data path.

## Change guide

When adding a route, provider, binding, cron, or deployable, update this file
and the corresponding source-of-truth config in the same change. Keep route
ownership, auth mode, and secret location explicit so a new client cannot
accidentally bypass the BFF or expose a server credential.
