# ValphaSignet — Build & Deploy Guide

## Stack
- **Frontend**: SvelteKit (Svelte 5 runes) → Vercel (Hobby, region `sin1`).
- **Gateway**: Cloudflare Worker (`valphasignet-gateway`) — Hono + D1 + DOs + KV + Workers AI.
- **Auth**: Clerk (RS256 JWT, custom domain `clerk.valphasignet.xyz`).
- **DB**: Supabase (PostgreSQL, region `ap-southeast-1`) — server-side only (`supabaseAdmin` service-role).
- **Providers**: Finnhub (quotes, 60/min free tier), Yahoo (crypto + history), TradingView (screener), OpenRouter (AI insights), FMP (company profiles → sector/industry, cached 1d via `/api/fmp/profile`).

## Subprojects
- `mobile/` — ReactLynx (Lynx + Rspeedy) app. M1 skeleton exists (`src/` with App/ConnectScreen + gateway client) but is still unbuilt/unmapped — see `mobile/README.md`.
- `app-native/` — Capacitor Android shell (native WebView over the live site). The active mobile path — deploy via `cap sync android` + Android Studio, not Vercel/Workers.

See [docs/system-map.md](docs/system-map.md) for the current runtime, route,
ownership, and deployment map.

## Commands
```bash
# Rotate a secret across Vercel + Worker + GitHub in one shot (prompts hidden;
# revoking the OLD key in the provider dashboard remains manual):
./scripts/rotate-secret.sh CLERK_SECRET_KEY
# Typecheck
npx tsc -p gateway/tsconfig.json    # gateway (Worker)
npm run typecheck                    # app (svelte-check)

# Deploy gateway (Worker — picks up wrangler.jsonc). ALWAYS stamp the Sentry
# release with the deployed sha so gateway events group with app deploys:
npx wrangler deploy --define __GATEWAY_RELEASE__:'"valphasignet@$(git rev-parse HEAD)"'
# (plain `npx wrangler deploy` works too — events then carry no release tag)

# Regenerate the pnpm lockfile after ANY dependency change (Vercel builds with pnpm)
pnpm install --lockfile-only

# Deploy app (push triggers Vercel auto-deploy)
git push origin main

# D1 queries (read-only)
npx wrangler d1 execute valphasignet --remote --command "SELECT ..."

# Supabase migration
npx supabase db push   # or paste SQL into dashboard SQL Editor
```

## Gateway architecture (`gateway/src/`)
- **L1/L2/L3 cascade** (`routes/quotes.ts`): edge cache (s-maxage=10) → D1 `cached_quotes` (TTL 30s open) → Finnhub (DO-gated). All write-through non-blocking via `ctx.waitUntil`.
- **Dynamic warm** (`routes/warm.ts`): queries `getHeldSymbols(env)` (Supabase assets, RPC-first with JS fallback) → warms exactly what users hold (stock list cap 50 ≈ the budget DO's sustained 54/min refill; Yahoo fallback cap 16; fallback to hardcoded 8). Runs via the single `* * * * *` cron (the 13:25 pre-market cron was removed — it double-fired vs the minute cron and drifted off ET in winter) + **demand-warm on fetch** (self-heals Cloudflare cron stalls; auth-critical routes `/clerk-api`, `/ws/*`, `/auth/token`, `/assets` and `/stripe/*` are exempt to protect their subrequest budget; `/quotes/batch` is deliberately NOT exempt, so a cold first visit warms its own symbols).
- **Cron resilience** (`lib/schedule.ts`): widened windows + KV last-run stamps — economic-check runs in the first 15 min of every 4th hour (3.5h stamp), daily prune the full 03:00 UTC hour (23h stamp), record-prices 2-min catch-up window. Warm → alert-check are CHAINED (alerts read the rows warm just wrote). Budget-DO leases: per-lease timestamps + caller deadlines (an abandoned acquire-race can no longer leak slots/tokens).
- **Public-surface rate limits** (`lib/http.ts limitIp`, fail-open): `/clerk-api` non-GET, `/fx/latest`, both WS handshakes, `/sentry-envelope` — in addition to the per-user 200/min authed limit.
- **Supabase layer** (`lib/supabase-rest.ts`): `rest()` failures now log + capture to Sentry; `getActiveAlertRules` throws on ANY error (no silent alert blackouts); preference maps are KV-cached 60s; `countWatchlist` uses HEAD + `count=exact`. RPC helpers (`batch_touch_rules`, `add_watchlist_item`, `reorder_watchlist`, `held_symbols`) collapse multi-call patterns — migration `025_gateway_rpc_helpers.sql` is **applied & verified live** (2026-09-28); the legacy fallback paths remain as safety nets.
- **Finnhub budget** (`finnhub-budget.do.ts`): singleton DO, token-bucket (CAPACITY 55, REFILL 0.9/s ≈ 54/min). `fetchQuotes` retries (4× 800ms) on budget contention.
- **Auth** (`auth.ts`): dual-mode — Clerk JWT (RS256/JWKS, cached 1h) OR `INTERNAL_API_SECRET` (BFF/cron). `c.set('auth', ctx)` exposes userId to handlers.
- **Clerk proxy** (`routes/clerk-proxy.ts`): caches FAPI GETs in KV (`environment` 1h, `client` 5s). Upstream fetch bounded to 8s (`UPSTREAM_TIMEOUT_MS`).
- **Clerk Backend API** (`lib/clerk-api.ts`): the ONE raw `api.clerk.com` client on the Worker (3s timeout, 1h cache + 60s negative cache). Any new management-API call belongs here, not inline in routes.
- **Sentry relay** (`routes/sentry-tunnel.ts`): `POST /sentry-envelope` — the browser SDK's ingest tunnel (host-allowlisted, 256KB cap, IP rate-limited). Mirrors the BFF's `/api/sentry-tunnel` (kept as the VITE_WORKER_URL-unset fallback).
- **Notifications/watchlist reads** (`routes/notifications.ts`, `routes/watchlist.ts`): user-scapped reads via PostgREST, JWT-authed (avoids Vercel cold starts).
- **AI insights** (`lib/openrouter.ts`): shared client with model fallback chain (Nemotron → Llama 3.1 8B). Alert pipeline in `routes/alert-check.ts`.

## App architecture (`src/`)
- **Queries**: TanStack Svelte Query. `createAuthQuery` prefixes keys with `['auth', userId]`. SSR prefetch via `useHydrate(data.queryClientState)`.
- **Quotes**: browser → Worker directly (the legacy-named `fetchEngineQuotes` helper via `VITE_WORKER_URL`, JWT bearer). Circuit breaker (3 failures → 2-min pause). **One FIXED query key** `['quotes','batch']` (`queryKeys.quotes.batch()`): the symbol union must NEVER be part of the key (key churn on the staged boot union growth caused duplicate full /quotes/batch fetches). `useQuotes`' queryFn reads the live union registry at call time; a union-catchup `$effect` fires ONE refetch when the union drifts from the last-fetched set. Server prefetchers (watchlist `+page.server.ts`) must mirror the fixed key exactly.
- **Polling policy (Yahoo-style)**: the WS streams STAY connected (even hidden tabs); REST polling backs off instead — hidden tabs poll quotes at >= 60s (notifications 120s), the WS 60s re-assert heartbeat skips while hidden, reconnect backoff caps at 30s (hidden tabs never faster than 30s), and `visibilitychange → visible` triggers ONE immediate quotes refetch (`refetchOnWindowFocus` is false — focus fires on every click). WS drops only force a REST backfill if the last successful poll is > 30s old (`WS_DROP_REFETCH_MIN_MS` in `portfolio.svelte.ts`) — a flapping socket must not refetch-storm. Cold-start (all-`missing`) responses escalate the re-probe cadence (base → ×2 → ×4 → … capped 120s) and trip the circuit breaker after 6 consecutive misses (`COLD_TRIP_THRESHOLD`) — the breaker never freezes on the first 2 misses (true cold-edge warm-up).
- **News**: ONE shared query per limit — dashboard card + `BreakingNewsBanner` both use `marketNewsQueryOptions(50)` (single key + `POLL.news` cadence; the card slices 6, the banner slices 5). The SSR prefetch uses the same limit 50. Do not give the banner its own key/interval — the provider cache only turns over every 5 min.
- **Portfolio**: SSR-prefetched in `dashboard/+page.server.ts` (`/api/assets` embeds quotes). `usePortfolioWithQuotes` merges embedded + live quotes.
- **Charts**: lightweight-charts v5 for financial time-series (candlestick via `chartAction`, panes, WS streaming); **@tanstack/charts** (exact-pinned, pre-1.0) for donuts/bars/lines/areas via `defineChart` + marks (`pie`/`radialArc`, `barY`, `lineY`, `areaY`). SVG mark attrs can't resolve CSS vars — use `resolveCssVar` at the scoped container. Custom SVG sparklines. `toUnix` handles both date-only + ISO.
- **StockChart** (`src/lib/charts/StockChart.svelte`) — the stock page's single chart card:
  ```
  StockChart.svelte
  ├── Card (shadcn)
  │   ├── ChartHeader — Symbol (StockLogo + Live badge), Price (WS `useLiveTrades.lastPrice`,
  │   │                 fallback last close), Change (vs prev close, teal/red)
  │   ├── ChartToolbar — Button (ranges, `bind:range`), Tabs (candles/area/line),
  │   │                  DropdownMenu (volume pane + live updates toggles)
  │   └── LightweightChart — Candlestick (or area/line) + Volume (lower pane:
  │                          v5 pane index 1, 4:1 stretch, per-point up/down
  │                          colors via `candlesToVolume`)
  ```
  Volume plumbing lives in `chartAction` (`volume` param) and passes through the `LightweightChart` wrapper (`volume`/`volumeOptions` props). Trade markers unchanged (`markers-overlay`).
- **Tick table**: vanilla custom element `<vsl-tick-table>` (virtualized, client-sortable).
- **AI Chat** (`/chat` → `api/chat`): SvelteKit route streams from **Vercel AI Gateway** (OpenAI-compatible, `AI_GATEWAY_API_KEY`) with model `inclusionai/ling-3.0-flash-fin` (free, finance-tuned, text-only). Portfolio-aware system prompt embeds `getActiveAssets` + `getWatchlist`. Daily quotas per tier via `ai_usage_daily` (migration 021, atomic `claim_ai_usage` RPC; limits live in `packages/shared/src/tiers.ts` `aiChat/aiFinancialAnalysis/aiPortfolioAnalysis/aiNewsAnalysis`). History is client-side localStorage (`vsl-chat-${userId}`, last 50) — quota can't be bypassed by clearing it. Worker OpenRouter insight pipeline is unchanged.
- **Sentry**: DSN single-source = `src/lib/sentry-dsn.ts` fallback + `PUBLIC_SENTRY_DSN` override (must match wrangler.jsonc `SENTRY_DSN`). Releases: server + client share `valphasignet@<full-sha>` (client via vite `define` `__APP_RELEASE__`, server via `VERCEL_GIT_COMMIT_SHA`), gateway via wrangler `define` `__GATEWAY_RELEASE__` (stamp at deploy — see Commands). Client sourcemaps upload ONLY when `SENTRY_AUTH_TOKEN`+`SENTRY_ORG`+`SENTRY_PROJECT` are all set in Vercel (maps are deleted after upload; unset → no maps generated at all). Client ingest tunnels through the Worker `/sentry-envelope` (BFF `/api/sentry-tunnel` fallback). Clerk Backend API calls go through `lib/server/clerk-api.ts` (app) / `gateway/src/lib/clerk-api.ts` (Worker) — never inline in routes.
- **Atomic trades**: `close_position` + `open_or_merge_position` Postgres RPCs (migration 012). Code falls back to multi-step if RPC unavailable.

## Critical env vars (Vercel Production)
| Var | Purpose |
|-----|---------|
| `VITE_WORKER_URL` | `https://valphasignet-gateway.napath8899.workers.dev` — browser→gateway calls (quotes, notifications, watchlist) |
| `CLERK_SECRET_KEY` | `sk_live_...` — svelte-clerk SSR auth (`authenticateRequest`) |
| `PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_live_...` — ClerkJS bootstrap |
| `PUBLIC_CLERK_PROXY_URL` | `https://valphasignet-gateway.napath8899.workers.dev/clerk-api` — routes ClerkJS through the Worker |
| `INTERNAL_API_SECRET` | BFF→gateway auth (cron, warm, admin) |
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway key for `/api/chat` (Ling 3.0 Flash Fin) |
| `LINE_CHANNEL_SECRET` | HMAC-SHA256 verification of the `/api/line/webhook` signature (Vercel only) |
| `LINE_CHANNEL_ACCESS_TOKEN` | Messaging API push/reply token (set on BOTH Vercel and the Worker secret) |

## LINE production checklist

- **Vercel (Production env)**: `LINE_CHANNEL_SECRET` + `LINE_CHANNEL_ACCESS_TOKEN` set (`npx vercel env ls`).
- **Cloudflare Worker**: `npx wrangler secret list` shows `LINE_CHANNEL_ACCESS_TOKEN` (push-only; the Worker never sees the secret).
- **LINE Developer Console** (Messaging API channel): Webhook URL = `https://www.valphasignet.xyz/api/line/webhook` (MUST be the www host — the apex 308-redirects to www and LINE does not follow redirects), "Use webhook" = ON, "Verify" button succeeds.
- **OA friend-add URL** = `https://line.me/R/ti/p/@355wfaqz` (QR code + all marketing links + Vercel env `VITE_LINE_OA_URL`). `@valphasignet` is the OA display name only — as a URL it 404s (#110 regression, fixed 2026-10-12).
- **Smoke**: `node scripts/ops-smoke.mjs` includes `line webhook no-sig -> 401` (live + signature-enforcing).
- **Inbound path**: LINE → Vercel webhook ONLY (signature-verified, per-event error isolation). The Worker has NO webhook — outbound push only.
- **Link flow**: 6-digit CSPRNG code, 10-min expiry, atomic single-use redemption (`linkLineAccount` guarded by code+expiry in the UPDATE) + unique partial indexes (`line_user_id` — migration 011; `pending_link_code` — migration 027, apply via SQL editor).

## Telegram production checklist

- **Supabase (SQL editor first!)**: apply `supabase/migrations/030_telegram_notifications.sql` — `ALTER TYPE alert_channel ADD VALUE 'telegram'` standalone (ADD VALUE can't run in a transaction), then the preference columns + `telegram_logs` ledger + unique partial index on `telegram_chat_id`.
- **Bot**: `@BotFather` → `/newbot` → `TELEGRAM_BOT_TOKEN`. Set on Worker (`npx wrangler secret put TELEGRAM_BOT_TOKEN`) AND Vercel (webhook replies use it).
- **Webhook (Vercel only)**: invent `TELEGRAM_WEBHOOK_SECRET`, set on Vercel, then register once: `curl -X POST https://api.telegram.org/bot<TOKEN>/setWebhook -d url=https://www.valphasignet.xyz/api/telegram/webhook -d secret_token=<SECRET>` (MUST be the www host). Telegram echoes it as `X-Telegram-Bot-Api-Secret-Token` — verified constant-time in `src/lib/server/telegram.ts`.
- **Deep link**: `VITE_TELEGRAM_BOT` (bot username, no @) builds `t.me/<bot>?start=<code>` — the /start payload carries the 6-digit code, the webhook links `telegram_chat_id` atomically (guard shape = linkLineAccount).
- **Inbound path**: Telegram → Vercel webhook ONLY. `my_chat_member` status `kicked` (user blocked the bot) auto-unlinks. The Worker has NO webhook — outbound push only.
- **Delivery**: free-form sendMessage, NO parse_mode (AI insight text can never break markup). Tier-capped via `telegram_logs` (`telegramAlertsPerDay` free 1 / premium 5 / investor 10 — spam control; sends are free). Free tier max 1 Telegram rule.

## Web Push production checklist

- **Supabase (SQL editor first!)**: apply `supabase/migrations/031_push_subscriptions.sql` (one table + index, no enum change — push rides on the in-app channel, it is NOT a per-rule channel).
- **Keys (no Firebase project — raw W3C VAPID via the `web-push` package)**: generate once (`npx web-push generate-vapid-keys`), set on Vercel: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, and **`PUBLIC_VAPID_KEY` = same public key** (inlined into the client bundle for `pushManager.subscribe`).
- **Service worker**: the push/notificationclick handlers live in `public/sw-push.js`, injected into the generated Workbox SW via `workbox.importScripts` in `vite.config.ts`. Keep it dependency-free (no imports — it runs inside the SW).
- **Send path**: Worker alert-check batches triggered in-app alerts → `POST /api/push/dispatch` (INTERNAL_API_SECRET bearer) → BFF fans out per device via `web-push` (Node crypto — the Worker can't run it). Dead subscriptions (410/404) are pruned automatically; max 5 devices/user.
- **iOS**: push only works for installed PWAs (16.4+) — the Settings card detects this and shows the Add-to-Home-Screen hint. `navigator.standalone` is the legacy signal.
- **Android native (Capacitor shell)**: FCM via `@capacitor-firebase/messaging` (web push does not exist inside Android WebView). The Settings card detects `window.Capacitor.isNativePlatform()` and switches to the FCM flow (`enableAndroidNativePush`). Requires: `app-native/android/app/google-services.json` (package `xyz.valphasignet.app`, Firebase project `valphasignet`) + the `com.google.gms.google-services` Gradle plugin (already wired with auto-apply in `app-native/android/app/build.gradle`) + `FIREBASE_SERVICE_ACCOUNT` (service-account JSON) on Vercel for the BFF send path (`sendViaFcm`). FCM tokens ride the same `push_subscriptions` table (`platform='android-native'`, `p256dh`/`auth` hold `'fcm'` placeholders); dead tokens (`messaging/registration-token-not-registered`) are pruned on send. After ANY app-native dep change: `cd app-native && npm install && npx cap sync android`, then build via Android Studio.
- **APK = Premium perk (2026-10)**: the `(app)` layout gates the native shell to Premium+ — free members see an upgrade card (SSR `data.tier` decides instantly; the client subscription query confirms when SSR fail-opened to 'free'; query errors fail-OPEN so a flaky network never locks a real member out; `/pricing` always passes for checkout). Browsers are never gated. The Capacitor runtime is eager-loaded in the ROOT layout (`import '@capacitor/core'`) — remote-URL shells don't inject it, and without it every isCapacitorNative() check (gate, push toggle) sees a plain browser. **UI RETIRED (2026-10-18)**: APK hosting + the Settings download card were REMOVED — install is browser add-to-home-screen (PWA) on BOTH platforms, same as iOS; nothing to host. The Settings web-push card is OWNER-ONLY (`src/lib/push/push-ui-allowlist.ts` — hardcoded ID + optional `PUBLIC_PUSH_UI_USER_IDS` comma-separated env), hidden from every other user. Backend dispatch + `push_subscriptions` stay LIVE for existing subscriptions — do not rip them out. `app-native/` + FCM stay dormant-but-functional for any legacy APK installs (the shell loads the live site; the `(app)` gate above still protects them). If APK hosting is ever needed again: self-host at `public/valphasignet.apk` (the repo is PRIVATE — GitHub Releases 404s signed-out users) and restore the Settings card behind the push allowlist.

## Gotchas
- **`vercel.json` `rewrites` is INCOMPATIBLE** with `"framework":"sveltekit"` — corrupts the route manifest → 500 on all routes. Use a SvelteKit route or the absolute Worker URL instead.
- **Cloudflare cron `* * * * *`** stalls periodically (platform throttle). The demand-warm on the fetch path (`index.ts`) self-heals it.
- **`.env.vercel`** is a stale `vercel env pull` snapshot — secret values appear empty but may be set in the live env. Verify via the deployed build, not the file.
- **Clerk session JWTs** have a 60s lifetime, but the proxy-token system (`src/lib/server/app-token.ts`) mints a 15-min app token that cuts refreshes ~18×, so this is largely mitigated. You can still raise the JWT lifetime to 5min in the Clerk dashboard for further reduction.
- **svelte-check is slow** (~2-5 min) — always run with a long timeout.
- **Supabase migration files have duplicate numbers** (`003` ×2, `012` ×2 — legal, historical). NEVER rename applied migration files: remote history is keyed by filename, so a rename makes the platform re-run (or orphan) them. New migrations continue from the highest existing number (D1: `gateway/migrations`, next 0013+; Supabase: `supabase/migrations`, next 026+). **Schema reconciled against live 2026-09-29**: `cached_quotes` (003) and `rsi_cache` (009) were dropped via the dashboard (files carry SUPERSEDED headers — do not re-run), and 8 undocumented abandoned objects (`domains`, `domain_checks`, `latest_domain_checks`, `audit_log`, `exchange_accounts`, `transactions`, `wallet_links`, `wallets` — an old wallet/domain-monitor experiment, 0 code consumers) were dropped the same way. All remaining live tables map 1:1 to migration files.
- **The D1 remote ledger ALSO has quirks** (`SELECT name FROM d1_migrations`): a renamed `0002` exists twice (`0002_create_cached_news.sql` + `0002_cached_news.sql`) and an orphaned `0004_sectors.sql` was re-applied as `0005_cached_sectors.sql`. Harmless — future filenames (0013+) apply cleanly — but don't "clean up" the local dir to match; the local files are the source of truth going forward.
- **The live Supabase schema is HAND-MANAGED** (dashboard SQL editor), not CLI-migrated — `_sqlx_migrations` holds one legacy row and no `supabase_migrations` history exists. Migration files are documentation of intent, NOT a ledger: NEVER run `supabase db push` blind (it would replay everything against a diverged schema). Apply schema changes via the SQL editor, then mirror them as an idempotent migration file (see `018_reconcile_live_schema.sql`).
- **The marketing build's `mkdir ../.svelte-kit` workaround is REQUIRED** (tested by removing it — build fails in 138ms): `marketing/vercel.json` stubs an empty `../.svelte-kit/tsconfig.json` because rolldown-vite's resolver walks up from `marketing/` and throws `Tsconfig not found` — the root `tsconfig.json` extends `./.svelte-kit/tsconfig.json`, which only exists after `svelte-kit sync` (never run in marketing-only Vercel builds). Don't "clean this up" without replacing the mechanism.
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
- **CSP is ENFORCING (Phase 2, #58→#60→flip)** — `cspEnforce` handle in `src/hooks.server.ts` sets `Content-Security-Policy` on HTML responses (Report-Only soak ran clean; `blob:` worker-src fix came from real `[csp]` reports). Directive sources: Clerk's official CSP guide requires `clerk.valphasignet.xyz` (FAPI), `challenges.cloudflare.com` (Turnstile captcha), `*.protect.clerk.com` (abuse protection) in `script-src`/`connect-src`/`frame-src` as applicable; `img.clerk.com` avatars; the Worker gateway (fetch + WS). `style-src 'unsafe-inline'` is REQUIRED by Clerk's runtime CSS-in-JS; `script-src 'unsafe-inline'` is required by SvelteKit's inline hydration-data script — dropping it requires `kit.csp` nonce machinery (not worth it while Clerk is in play). Violations POST to `/api/csp-report` → `[csp]` lines in `vercel logs` (inspect: `npx vercel logs --environment production | grep csp`). If a new external origin is ever added to the client, it MUST be added to the CSP or the browser will block it.
- **Vercel installs dependencies with PNPM, and the repo is pnpm-ONLY** — `package-lock.json` was removed (PR history: its coexistence caused 4 failed production deploys, `ERR_PNPM_OUTDATED_LOCKFILE`, because npm installs update only their own lockfile). After ANY `package.json` dependency change, run `pnpm install --lockfile-only` at the repo root and commit `pnpm-lock.yaml` in the same PR. Do NOT reintroduce npm lockfiles. Local builds with npm against an existing node_modules keep working, which hides divergence — always regenerate the pnpm lockfile.
- **pnpm is pinned to 12.30.1 by `packageManager` in `package.json`** (2026-12-22; before that CI pinned pnpm 10 and Vercel ran an unpinned pnpm 9 or 10). Settings live in `pnpm-workspace.yaml`, because pnpm 11+ ignores the old `pnpm` field in `package.json`. `allowBuilds` must list every dependency that has an install script, as `true` or `false`: pnpm 11+ fails the install when one is missing. CI reads the pin (no `version:` in `pnpm/action-setup`). Vercel only honours the pin when the project has `ENABLE_EXPERIMENTAL_COREPACK=1`; without it Vercel runs pnpm 10, which still installs this lockfile but ignores `pnpm-workspace.yaml`. pnpm 11+ also refuses package versions published less than `minimumReleaseAge` (default one day) ago; use `minimumReleaseAgeExclude` for a package that must be installed sooner.
- **Never merge on truncated check output** — `gh pr checks --watch | tail -N` can hide a failing check row (this merged #74/#75 while the Vercel app build was erroring). Always let the full checks table render and confirm every row says `pass`.
- **svelte-clerk `<SignIn>` props: `path` requires `routing="path"`** — `path` + `routing="virtual"` THROWS at SSR render time (500 on every load of the page, #116). Default hash routing (no `path`, no `routing` props) is the supported loop-safe config for embedded/callback pages.
- **Extensions can kill clerk-js client-side** (`ERR_BLOCKED_BY_CLIENT` → `M_ID` TypeError in a 200.js chunk) — symptom: raw 500/404 error pages on auth pages while the server is healthy. `+error.svelte` detects the signatures and renders a "pause your ad-blocker / switch DNS" card; the sso-callback arms a 15s recovery guard on every load.
- **SSR-prefetched TanStack data serializes Dates to strings** — `+page.server.ts` caching `res.json()` + SvelteKit re-serialization means hydrated entries carry ISO strings even when the client queryFn revives them (the #118 `date.getTime is not a function` crash). Revive at the consumption boundary (`useAnalytics().equitySeries` pattern), not just in the queryFn.
- **`kit.files.assets` is `public/`, NOT SvelteKit's default `static/`** (`svelte.config.js`) — files placed in `static/` are silently not served (bit the crypto logo SVGs; they live in `public/crypto-logos/`).
- **CSP `img-src` allowlist** — stock logos load from `https://s3-symbol-logo.tradingview.com` (added after `[csp] blocked: apple.svg` reports showed initials-everywhere). Any new external image host MUST be added to `img-src` in `src/hooks.server.ts` or images silently fall back.
- **Android WebView blocks third-party cookies by default** — the Capacitor shell MUST call `CookieManager.setAcceptThirdPartyCookies(webView, true)` (+ `flush()`) in `MainActivity.load()` or the Clerk OAuth session handoff (cross-origin via the Worker-hosted FAPI proxy) silently drops cookies and the app bounces /login ↔ (app) 307 forever. If auth breaks in the app shell but works in a mobile browser, check this first.

## Contribution notes
- Keep PR bodies and PR comments concise and technical.
