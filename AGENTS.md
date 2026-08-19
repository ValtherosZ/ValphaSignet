# ValphaSignet — Build & Deploy Guide

## Stack
- **Frontend**: SvelteKit (Svelte 5 runes) → Vercel (Hobby, region `sin1`).
- **Gateway**: Cloudflare Worker (`valphasignet-gateway`) — Hono + D1 + DOs + KV + Workers AI.
- **Auth**: Clerk (RS256 JWT, custom domain `clerk.valphasignet.xyz`).
- **DB**: Supabase (PostgreSQL, region `ap-southeast-1`) — server-side only (`supabaseAdmin` service-role).
- **Providers**: Finnhub (quotes, 60/min free tier), Yahoo (crypto + history), TradingView (screener), OpenRouter (AI insights), FMP (company profiles → sector/industry, cached 1d via `/api/fmp/profile`).

## Subprojects
- `mobile/` — ReactLynx (Lynx + Rspeedy) app. Currently an **unbuilt scaffold** (`src/` is empty). See `mobile/README.md`.

See [docs/system-map.md](docs/system-map.md) for the current runtime, route,
ownership, and deployment map.

## Commands
```bash
# Typecheck
npx tsc -p gateway/tsconfig.json    # gateway (Worker)
npm run typecheck                    # app (svelte-check)

# Deploy gateway (Worker — picks up wrangler.jsonc)
npx wrangler deploy

# Deploy app (push triggers Vercel auto-deploy)
git push origin main

# D1 queries (read-only)
npx wrangler d1 execute valphasignet --remote --command "SELECT ..."

# Supabase migration
npx supabase db push   # or paste SQL into dashboard SQL Editor
```

## Gateway architecture (`gateway/src/`)
- **L1/L2/L3 cascade** (`routes/quotes.ts`): edge cache (s-maxage=10) → D1 `cached_quotes` (TTL 30s open) → Finnhub (DO-gated). All write-through non-blocking via `ctx.waitUntil`.
- **Dynamic warm** (`routes/warm.ts`): queries `getHeldSymbols(env)` (Supabase assets) → warms exactly what users hold (cap 40, fallback to hardcoded 8). Runs via cron + **demand-warm on fetch** (self-heals Cloudflare cron stalls).
- **Finnhub budget** (`finnhub-budget.do.ts`): singleton DO, token-bucket (CAPACITY 55, REFILL 0.9/s ≈ 54/min). `fetchQuotes` retries (4× 800ms) on budget contention.
- **Auth** (`auth.ts`): dual-mode — Clerk JWT (RS256/JWKS, cached 1h) OR `INTERNAL_API_SECRET` (BFF/cron). `c.set('auth', ctx)` exposes userId to handlers.
- **Clerk proxy** (`routes/clerk-proxy.ts`): caches FAPI GETs in KV (`environment` 1h, `client` 5s). Upstream fetch bounded to 8s (`UPSTREAM_TIMEOUT_MS`).
- **Notifications/watchlist reads** (`routes/notifications.ts`, `routes/watchlist.ts`): user-scapped reads via PostgREST, JWT-authed (avoids Vercel cold starts).
- **AI insights** (`lib/openrouter.ts`): shared client with model fallback chain (Nemotron → Llama 3.1 8B). Alert pipeline in `routes/alert-check.ts`.

## App architecture (`src/`)
- **Queries**: TanStack Svelte Query. `createAuthQuery` prefixes keys with `['auth', userId]`. SSR prefetch via `useHydrate(data.queryClientState)`.
- **Quotes**: browser → Worker directly (the legacy-named `fetchEngineQuotes` helper via `VITE_WORKER_URL`, JWT bearer). Circuit breaker (3 failures → 2-min pause).
- **Portfolio**: SSR-prefetched in `dashboard/+page.server.ts` (`/api/assets` embeds quotes). `usePortfolioWithQuotes` merges embedded + live quotes.
- **Charts**: lightweight-charts v5 (candlestick via `chartAction`), layerchart/shadcn (line/bar/radial), custom SVG sparklines. `toUnix` handles both date-only + ISO.
- **Tick table**: vanilla custom element `<vsl-tick-table>` (virtualized, client-sortable).
- **Atomic trades**: `close_position` + `open_or_merge_position` Postgres RPCs (migration 012). Code falls back to multi-step if RPC unavailable.

## Critical env vars (Vercel Production)
| Var | Purpose |
|-----|---------|
| `VITE_WORKER_URL` | `https://valphasignet-gateway.napath8899.workers.dev` — browser→gateway calls (quotes, notifications, watchlist) |
| `CLERK_SECRET_KEY` | `sk_live_...` — svelte-clerk SSR auth (`authenticateRequest`) |
| `PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_live_...` — ClerkJS bootstrap |
| `PUBLIC_CLERK_PROXY_URL` | `https://valphasignet-gateway.napath8899.workers.dev/clerk-api` — routes ClerkJS through the Worker |
| `INTERNAL_API_SECRET` | BFF→gateway auth (cron, warm, admin) |

## Gotchas
- **`vercel.json` `rewrites` is INCOMPATIBLE** with `"framework":"sveltekit"` — corrupts the route manifest → 500 on all routes. Use a SvelteKit route or the absolute Worker URL instead.
- **Cloudflare cron `* * * * *`** stalls periodically (platform throttle). The demand-warm on the fetch path (`index.ts`) self-heals it.
- **`.env.vercel`** is a stale `vercel env pull` snapshot — secret values appear empty but may be set in the live env. Verify via the deployed build, not the file.
- **Clerk session JWTs** have a 60s lifetime, but the proxy-token system (`src/lib/server/app-token.ts`) mints a 15-min app token that cuts refreshes ~18×, so this is largely mitigated. You can still raise the JWT lifetime to 5min in the Clerk dashboard for further reduction.
- **svelte-check is slow** (~2-5 min) — always run with a long timeout.
- **Client-error diagnostics loop is permanent infra** — the root error boundary (`src/routes/+error.svelte`, PR #54) POSTs crashes to `/api/client-error`, which logs `[client-error]` lines in `vercel logs`. It also auto-reloads once on chunk-load failures (stale tabs after a deploy). Inspect: `npx vercel logs --environment production | grep client-error`.
- **Clerk allowed-origins are exact-match only** (no wildcards). Every new Vercel **preview** deployment URL must be added to the Clerk instance or sign-in fails with an origin error. One-liner (needs `CLERK_SECRET_KEY`):
  ```bash
  curl -s -X PATCH https://api.clerk.com/v1/instance \
    -H "Authorization: Bearer $CLERK_SECRET_KEY" -H "Content-Type: application/json" \
    -d '{"allowed_origins":[<existing origins>, "https://valphasignet-<hash>-<team>.vercel.app"]}'
  ```
  GET the current list first (`GET /v1/instance` → `allowed_origins`) — the PATCH **replaces** the whole array, so include every existing origin plus the new one. Production origins (`valphasignet.xyz`, `www.`) must never be dropped.
- **Authorized redirect URLs (`/v1/redirect_urls`) are a SEPARATE allowlist** from `allowed_origins` — and `PATCH /v1/instance` **silently ignores** a `redirect_urls` field (returns 204 without applying). If this list is empty, every OAuth callback (LINE/Google) fails with `400 resource_missmatch: Redirect url mismatch`. Manage via the dedicated resource:
  ```bash
  curl -s https://api.clerk.com/v1/redirect_urls -H "Authorization: Bearer $CLERK_SECRET_KEY"     # list
  curl -s -X POST https://api.clerk.com/v1/redirect_urls -H "Authorization: Bearer $CLERK_SECRET_KEY" \
    -H "Content-Type: application/json" -d '{"url":"https://www.valphasignet.xyz/**"}'             # add
  ```
  Current entries: localhost:5173, apex, www, valphasignet.vercel.app (all `/**`). Verify a provider end-to-end with the sign-in probe: POST `/v1/client/sign_ins?strategy=oauth_line` + `redirect_url=.../login` → expect 200 + an `access.line.me` authorize URL.
- **`sign_in_url` is dashboard-only** (Configure → Paths in Clerk dashboard; not in the Backend API). It currently points at `accounts.valphasignet.xyz` (a dead host — CF challenge). Non-blocking: the app uses `<SignIn/>` on `/login`; only Clerk fallback flows would hit it. Change it in the dashboard when convenient.
- **CSP is Report-Only (Phase 1, PR #58)** — `cspReportOnly` handle in `src/hooks.server.ts` sets `Content-Security-Policy-Report-Only` on HTML responses. Directives are a verified origin inventory: `clerk.valphasignet.xyz` (clerk-js/UI scripts, FAPI, OneTP iframes, `img.clerk.com` avatars) + the Worker gateway (fetch + WS share `connect-src`). `worker-src` needs `blob:` — clerk-js spawns a blob Worker (seen in real `[csp]` reports). No stripe.js (checkout is redirect-only), no external fonts (fontsource is bundled), all other images proxied through own `/api/*` routes. Violations POST to `/api/csp-report` → `[csp]` lines in `vercel logs` (inspect: `npx vercel logs --environment production | grep csp`). **Phase 2** (when the report stream has been clean for a while): flip the header to enforcing `Content-Security-Policy`, generate a per-request nonce in the handle, pass it to SvelteKit for the inline hydration script, add `nonce-...` to `script-src`, and drop `'unsafe-inline'` from `script-src` (keep it on `style-src` — Clerk injects inline styles). If a new external origin is ever added to the client, it MUST be added to the CSP or it will break in Phase 2.

## Contribution notes
- Keep PR bodies and PR comments concise and technical.
