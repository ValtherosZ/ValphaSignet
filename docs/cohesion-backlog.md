# ValphaSignet cohesion backlog

_Generated 2026-12-22 from a 23-lane read-only audit of `main` at `4a2c2a5`. The Copy and terminology agent died on the provider's rate limit after a long run, so I covered that lane with a focused pass of my own (section 3.15)._

About 280 distinct items after removing duplicates: 6 P0, about 115 P1 and about 160 P2, plus 15 decisions.

Read `docs/product-direction.md` first. It says what the product is, what it should offer, and what "cohesive and complete" mean. This backlog is the defect list that gets it there.

## How to read this

- **✅** means I checked the finding against the code myself. No mark means an audit lane reported it and it has not been checked yet. **❌** means it was reported and then corrected or downgraded.
- Size: **S** is under an hour, **M** is half a day to a day, **L** is more than a day.
- P0 is user-facing breakage, security or money risk. P1 is clear incoherence or missing production hygiene. P2 is polish.
- The full lane reports, with the auditors' reasoning and what each lane found already solid, are in `/private/var/folders/p2/hlnpqms17xng0x39xdtbmhxw0000gn/T/opencode/cohesion-audit/`.

## 1. Fix first (P0)

| ID | | What | Where | Size |
|---|---|---|---|---|
| ACC-1 | ✅ | Account deletion: if the Stripe cancellation throws, the handler still wipes the data, deletes the Clerk user and returns success. A paying customer keeps being billed for an account they can no longer sign into. | `src/routes/api/account/delete/+server.ts:56-67` | S |
| SEC-1 | ✅ | The Worker's `/earnings-insight` and `/analyst-insight` have no premium check. The gate exists only in the BFF proxies, and the Worker URL ships in the client bundle. | `gateway/src/index.ts:258-259` | S |
| MON-1 | ✅ | The buy endpoint passes quantity and cost into the RPC unvalidated. A negative quantity passes the buying-power check, opens a negative position and credits cash. | `src/routes/api/assets/+server.ts:352-372`; `supabase/migrations/012_atomic_trades.sql` | S |
| MON-2 | ✅ | "Recalculate cash" sums only the latest 50 closed trades, clamps at zero and overwrites the balance. | `src/routes/api/assets/+server.ts:181-195` | S |
| ALR-20 | ✅ | When the Cloudflare cron stalls (documented as recurring), price alerts stop firing. The demand-warm self-heal refreshes quotes but never re-runs alerts, and nothing alerts the owner. | `gateway/src/index.ts:382-396, 459-489` | S |
| ALR-1 | | Crypto alerts on watchlisted-but-not-held coins never fire: those symbols are never warmed and the check skips them silently. | `gateway/src/routes/warm.ts:83,88`; `gateway/src/routes/alert-check.ts:137-140` | S |

Eight more are small, verified and belong in the same first PR:

- **SEC-2** ✅ `PUT /alert-rules` never re-checks tier limits on either runtime, so a free user can patch LINE onto all three rules. `src/routes/api/alert-rules/+server.ts:105-113`; `gateway/src/routes/alert-rules.ts:97-105`.
- **SEC-4** ✅ Third-party headlines and URLs go into the digest HTML unescaped. `src/lib/email.ts:609`.
- **SEC-11** ✅ An unauthenticated PUT to `/api/alert-rules` returns 500 instead of 401. `src/routes/api/alert-rules/+server.ts:105-113`.
- **ALR-5** ✅ In the BFF fundamentals pipeline, a rule that includes LINE with no LINE account linked skips the Telegram send too. `src/routes/api/cron/evaluate-alerts/+server.ts:316`.
- **MON-3** ✅ `POST /fragments/positions` creates positions with no cash debit, tier check, idempotency key or merge. `src/routes/fragments/positions/+server.ts:20-38`.
- **API-2** ✅ The demand-warm gate checks `/auth-token` but the route is `/auth/token`, so token exchanges are never exempt. `gateway/src/index.ts:185` vs `:449`.
- **CLI-1** ✅ The chart WebSocket backoff never increments, so a dead gateway is retried about once a second. `src/lib/live/live-trade-hub.ts:113-121`.
- **AI-1** ✅ `/analyst-insight` never produces an insight: it reads `.content`/`.response` from a raw completion JSON, so the result is always null and never cached. `gateway/src/routes/analyst-insight.ts:48-56`.

## 2. Decisions

All 15 were answered in the owner interview on 2026-12-22 (`docs/owner-interview.md`). The short answers are below, and the questions stay for reference.

| # | Decision | Answer |
|---|---|---|
| 1 | Free LINE/Telegram on RSI/P/E alerts | Allowed, with daily caps, on every alert type |
| 2 | Thai language | English-only. Remove the Thai leftovers |
| 3 | Gain colour | Teal |
| 4 | Cash model | A real account: starting balance plus deposits and withdrawals, warnings only |
| 5 | Trade ledger scope | Partial closes yes. Fees no (this round). SET later |
| 6 | AI quotas | Rewritten around a journal coach. The stock insight is kept |
| 7 | Email opt-out | One-click token |
| 8 | Dead surfaces | Promo videos, `mobile/`, chart lab, fragments and the BFF twins are removed. `/monitor` stays as a "movers" view. The Worker is canonical. Stripe webhook: unknown for now, both handlers made identical |
| 9 | Marketing host | Both landings stay. Fix the Astro host and search settings, add it to CI |
| 10 | Digest timing | US market close. Fix the copy |
| 11 | Calendar timezone | New York time, labelled |
| 12 | Welcome splash | First visit only |
| 13 | Type the data layer | Yes, this round |
| 14 | Preview deployments | A bug. Fix it |
| 15 | Marketing package manager | Keep npm, add it to CI |

The questions, for reference:

1. **Free-tier LINE/Telegram on RSI/P/E alerts.** The Worker allows them with a daily cap; the BFF blocks them outright. Which is right? → ALR-4, ALR-14, TIER-19.
2. **Thai language.** English-only is a deliberate decision per the code comment, but a complete Thai dictionary, a dead language switcher and a doc claiming a TH/EN toggle are still in the repo. Re-enable or remove? → ONB-3, ONB-10, CHT-5, NEWS-9, TIER-17, SH-5, DES-13, ACC-8.
3. **Gain colour.** Teal (brand, charts) or emerald (text P&L). → DES-1, CHT-7, CHT-8, A11Y-1.
4. **Cash model.** New wallets start at $0. "Set balance" overwrites while the ledger adds and subtracts. `/account-balance` is not in the navigation. What is the one intended flow? → ONB-2, MON-11, SH-1.
5. **Trade ledger scope.** Broker fees, partial closes, and whether Thai exchange (SET) tickers are ever in scope. → MON-9, MON-10, ONB-4.
6. **AI quotas.** Four shared quota fields and the THB budget are never enforced. Wire them in or delete them? And does the free tier include AI chat or not (product yes, marketing no)? → TIER-3, TIER-5.
7. **Email opt-out.** No email has an unsubscribe link. Add one (settings link or one-click token)? → OUT-1.
8. **Dead surfaces.** Restore or delete the promo videos; archive `mobile/`; delete or gate `/charts-lab` and `/monitor`; keep or remove the BFF mirrors of Worker routes; and which Stripe webhook is registered in Stripe's dashboard? → MKT-6, DEAD-5, SEC-14, API-5, API-7.
9. **Marketing site host.** Both landings point their canonical at the app domain. Where is marketing meant to be served? → MKT-4, MKT-3.
10. **Digest timing.** The landing says "tomorrow at 08:00"; the cron sends at 04:00 Bangkok time. Change the copy or the schedule? → MKT-1.
11. **Economic calendar timezone.** New York time, Bangkok time, or the browser's? → NEWS-2.
12. **Welcome splash on every reload.** Intended? → ONB-7.
13. **Type-checking the data layer.** 13 files carry `@ts-nocheck`. Worth typing the Supabase schema? → SEC-18.
14. **Preview deployments.** Every preview URL is proxied to another product's worker. Bug or intent? → SEC-6.
15. **Marketing package manager.** `marketing/` builds with npm and commits an npm lockfile, while the repo is pnpm-only by rule. Document the exception and add it to CI, or move it to pnpm? → HYG-1.

## 3. P1 by theme

### 3.1 Alerts and notifications

- **ALR-2** A failed send still consumes the trigger, so the alert is lost for the whole cooldown window. `gateway/src/routes/alert-check.ts:158`. M
- **ALR-3** Notification preferences are cached for 30 minutes while the Settings copy says "immediately". `gateway/src/lib/supabase-rest.ts:14-15`. S
- **ALR-4** (decision 1) Free-tier LINE/Telegram: capped on the Worker for price alerts, blocked in the BFF for RSI/P/E alerts. `gateway/src/routes/alert-check.ts:267,337` vs `src/routes/api/cron/evaluate-alerts/+server.ts:319,333`. M
- **ALR-6** Linking LINE does not switch `line_enabled` on, unlike Telegram. `src/lib/db/notification-preferences.ts:140-145`. S
- **ALR-7** The notification columns `condition`, `delta_*`, `channels` and `insight` are written but never selected, so the rule chip and insight can never render. `gateway/src/lib/supabase-rest.ts:202`; `src/lib/db/alert-rules.ts:136,148`. S
- **ALR-8** `one_shot` is writable but never returned to the UI, so the "fired" pause state cannot be shown. `src/lib/db/alert-rules.ts:8,32`. S
- **ALR-19** Alert-condition logic is duplicated in the Worker and BFF pipelines with no parity test. `src/routes/api/cron/evaluate-alerts/+server.ts:30-71` vs `gateway/src/routes/alert-check.ts:515`. M
- **PRIV-3** ✅ Telegram consent is never logged: the `consent_log` CHECK has no `telegram` value and the insert error is swallowed. `supabase/migrations/023_consent_log.sql:11`. S
- **SEC-19** ✅ `telegram_pending_code` has no unique index, so a colliding code can link a chat to the wrong user. `supabase/migrations/030_telegram_notifications.sql`. S

### 3.2 Outbound messages (email, LINE, Telegram, push)

- **OUT-1** (decision 7) ✅ No email has an unsubscribe or opt-out link, and the digest carries an upsell. `src/lib/email.ts:360`; `gateway/src/lib/email-push.ts:545`. M
- **OUT-2** The AI insight never reaches the HTML email or the LINE bubble, only plain text, Telegram and in-app. `gateway/src/lib/line-push.ts:16-40`; `src/lib/email.ts:296-365`. M
- **OUT-3** Fundamentals alert subjects show raw metric ids ("AAPL pe_ratio Alert"). `src/routes/api/cron/evaluate-alerts/+server.ts:256`. S
- **OUT-4** ✅ The free digest's "Upgrade to Premium" button links to `/settings`, not `/pricing`. `src/lib/email.ts:554`. S
- **OUT-16** No "not financial advice" line on any outbound AI message. `gateway/src/lib/line-push.ts:401`; `src/lib/email.ts:552,802`. S

### 3.3 Tiers and paywall

- **SEC-3** The Investor-only RSI/P/E metrics are enforced only in the UI. `gateway/src/routes/alert-rules.ts:38-60`; `src/routes/api/alert-rules/+server.ts:23-47`. S
- **TIER-3** (decision 6) Four shared AI quota fields and the THB budget are never enforced; Settings shows a permanent "฿0.00 / ฿50". `packages/shared/src/tiers.ts:30-34`. M
- **TIER-5** The marketing pricing table says Free gets 1 rule, no LINE and no AI. The product gives 3 rules, 1 LINE rule and 5 AI chats a day. `marketing/src/components/Pricing.astro:54-59`. M
- **TIER-6** ✅ Both landings say "Free covers five positions, one alert rule". It is three. `src/lib/components/marketing/CloseCta.svelte:39`; `marketing/src/components/CloseCta.astro:32`. S
- **TIER-7** The pricing page says Investor "requires manual activation" right above a self-serve checkout button. `src/routes/(app)/pricing/+page.svelte:269`. S
- **TIER-8** ✅ The header "Upgrade" button is shown to paying Premium and Investor users. `src/routes/(app)/+layout.svelte:455-460`. S
- **TIER-9** The premium-gate 403 message lacks the "Upgrade" token, so clients show a plain error instead of the upsell. `src/routes/api/analyst-insight/+server.ts:25`. S
- **TIER-19** The support FAQ says LINE needs Premium, contradicting itself and the product. `src/routes/support/+page.svelte:34`. S

### 3.4 Money and portfolio

- **MON-4** `setCash`, `adjustCash` and `logBalance` accept any value, including negative amounts. `src/routes/api/assets/+server.ts:142-163, 293-301`. S
- **MON-5** ✅ The RPC hardcodes `asset_type 'stock'`, so crypto buys are stored as stocks. `supabase/migrations/012_atomic_trades.sql:114-115`. M
- **MON-6** The non-RPC close fallback has no zero-cost guard and can write `Infinity` into P&L. `src/lib/db/assets.ts:164`. S
- **MON-7** Any RPC error is treated as "function missing" and reruns on the fallback path, which has different semantics. `src/routes/api/assets/+server.ts:356-370`. S
- **MON-8** `updateCashBalance` is a read-then-write race although the atomic `adjust_cash` RPC exists. `src/lib/db/assets.ts:285-302`. S
- **MON-11** (decision 4) Two cash models for one number: "set balance" overwrites, the ledger adds and subtracts. `src/lib/components/SetBalanceForm.svelte`; `src/routes/(app)/account-balance/+page.svelte`. M
- **MON-9** (decision 5) Fees are not modelled in the trade ledger. M
- **MON-10** (decision 5) No partial close. Lowering quantity through Edit credits cash at cost, not at proceeds. M
- **CUR-1** ✅ Mixed currency on one screen: the dashboard KPIs follow the display-currency setting, while the holdings table right below hardcodes USD. The wallet, trades, analytics, account-balance and stock-page surfaces do too. `src/lib/components/HoldingsTable.svelte:49`. M

### 3.5 Security and privacy

- **SEC-5** ✅ `/analyst-insight` takes 1,200 characters of free text from the query string, puts it in the prompt and caches the result for everyone for the day. Today AI-1 masks this. `gateway/src/routes/analyst-insight.ts:22, 25, 44`. M
- **SEC-6** ✅ (decision 14) Every Vercel preview URL and `valphasignet.vercel.app` is proxied to another product's worker: the proxy forwards anything whose host is not one of the four app hosts. `src/hooks.server.ts:194-222`. S
- **SEC-7** ✅ The BFF Sentry tunnel has no origin check and no size cap. `src/routes/api/sentry-tunnel/+server.ts:24-47`. S
- **SEC-8** About ten unauthenticated provider proxies have no rate limit. `src/routes/api/yf/history`, `market-news`, `fmp/*`, `finnhub/*`. M
- **SEC-9** `/api/news-image` fetches arbitrary URLs for anyone, with a hostname-string blocklist only. `src/routes/api/news-image/+server.ts:17-45`. M
- **SEC-10** The public support form has no rate limit and sends email through Resend. `src/routes/support/+page.server.ts:21-42`. M
- **SEC-13** `/test-line`, `/test-line-ai` and `/test-email` are GETs that send real messages. Switch to POST. `gateway/src/index.ts:266-279`. S
- **API-7** (decision 8) Two live Stripe webhook handlers with different logic. `src/routes/api/stripe/webhook/+server.ts` vs `gateway/src/routes/stripe.ts:124`. S
- **ACC-11** No Clerk `user.deleted` webhook, so deleting a user in Clerk orphans all their Supabase data. M
- **ACC-12** ✅ The trades query key is not user-scoped and the cache is only cleared on sign-out, so an account switch can show the previous user's trades for up to 60 seconds. `src/lib/queries/trades.ts:60`; `src/lib/auth/AuthCacheGuard.svelte:13-22`. S
- **PRIV-1** The privacy policy predates Telegram and omits Telegram, web push and Sentry. `src/routes/privacy/+page.svelte:2, 47, 179`. M

### 3.6 AI features

- **AI-9** The daily digest's AI briefing reads a D1 table that nothing writes, so its "top market headlines" section is empty. `gateway/src/routes/daily-insight.ts:65-69`. S
- **AI-3** The streaming chat route sets no `maxDuration`. `src/routes/api/chat/+server.ts`. S
- **OBS-5** OpenRouter failures and AI quota are not observed anywhere. `gateway/src/lib/openrouter.ts:137`. M

### 3.7 Gateway and BFF API hygiene

- **API-1** The Worker returns 403 for an expired token, so the client's session-recovery hook, which fires on 401, never runs on Worker calls. `gateway/src/lib/http.ts:11-13`. S
- **API-3** On the Worker a Supabase read failure becomes an empty list for alerts, trades and notifications, while `/subscription` correctly returns 502. `gateway/src/routes/alert-rules.ts:28`; `gateway/src/routes/user-data.ts:93`. S
- **API-4** (decision 8) Dead routes with stale docs: `/candles`, `/news`, `/cron/warm`, `/cron/alert-check`. `gateway/src/index.ts:237, 243, 357`. S
- **API-5** (decision 8) The BFF mirrors of the Worker routes have drifted. `/api/watchlist` has no callers but its own tier logic. `src/routes/api/watchlist/+server.ts:29`. M
- **API-6** Six BFF routes have no callers: `fmp/dcf`, `fmp/insider-trading`, `fmp/profile`, `fmp/earnings-calendar`, `fred/dashboard`, `sec/facts`. S

### 3.8 Client data layer and live data

- **CLI-2** ✅ `/wallet` mounts the portfolio hook twice, in the page and in `WalletSummary`. `src/routes/(app)/wallet/+page.svelte:18`; `src/lib/components/WalletSummary.svelte:9`. S
- **CLI-3** Seven query files bypass the shared API client, so a dead session there never triggers recovery. `src/lib/queries/watchlist.svelte.ts:26` and others. M
- **CLI-4** Some queries cache an empty success on failure while their siblings deliberately throw. `src/lib/queries/economic-calendar.ts:29`; `sparklines.ts:15`; `trades.ts:43`. M

### 3.9 Charts and stock page

- **CHT-1** Today's candle is rebuilt from the first streamed trade after page load instead of being merged into the day's bar. Partly checked. `src/lib/live/use-live-trades.svelte.ts:111-133`. M
- **CHT-2** ✅ Sub-cent crypto shows "$0.00" on its own page. `src/lib/charts/StockChart.svelte:78-83`. S
- **CHT-3** ✅ A history fetch failure returns an empty array with status 200, so the chart says "No data available" with no error or retry. `src/routes/api/yf/history/+server.ts:22-24`. M
- **PERF-2** ✅ The stock page has `ssr = false`, so it renders nothing until JavaScript runs. `src/routes/(app)/stock/[symbol]/+page.ts:3`. M
- **CHT-5** (decision 2) The stock page is hardcoded English. M

### 3.10 Navigation, onboarding and first run

- **ONB-1** There is no first-run guidance. A new user lands on a dashboard of zeros. `src/routes/(app)/dashboard/+page.svelte:391`. M
- **ONB-2** ✅ (decision 4) New wallets start at $0 cash, so the first trade is rejected until the user finds Wallet, then Set Balance. `src/lib/db/assets.ts:304`. S
- **ONB-3** (decision 2) Thai is switched off while the repo still advertises it. `src/lib/i18n/index.ts:85-92`; `docs/system-map.md:30`. S
- **ONB-4** (decision 5) Symbol search covers US stocks and crypto only, with no copy saying so. `src/lib/server/screener.ts:51`. S
- **SH-1** ✅ (decision 4) `/account-balance`, a money page, and `/monitor` are reachable only by typing the URL. S
- **SH-3** ✅ "Help & Support" opens only a bug-report form. The FAQ page is not linked anywhere inside the app. `src/routes/(app)/+layout.svelte:286-294`. S
- **PWA-1** ✅ No offline fallback: `navigateFallback` is `null`. `vite.config.ts:76`. M
- **PWA-2** ✅ There is no install prompt flow. The only add-to-home-screen hint sits in the owner-only push card. S
- **PERF-1** The AI chat panel and its markdown library are statically imported into the shared app layout. `src/routes/(app)/+layout.svelte:47`. S

### 3.11 Design system and accessibility

- **DES-1** (decision 3) ✅ "Gain" is emerald in text and teal in charts. The dashboard theme has no positive/negative token, so 43 `text-red-500`, 29 `text-emerald-500` and 22 `bg-emerald-500` were hand-typed in app code. `src/routes/globals.css:110-111`. M
- **A11Y-1** Brand teal as text on white is 2.49:1, below WCAG AA's 4.5:1. `src/routes/globals.css:28, 214`. S
- **DES-2** Six hand-rolled status banners although `ui/alert` exists. It has no warning variant. `src/routes/(app)/dashboard/+page.svelte:183-243`. M
- **DES-3** `NotificationCard` hardcodes `#FFAA00` instead of the accent token. `src/lib/components/NotificationCard.svelte:47-57`. S
- **DES-4** The mono numeral style is used by three files. Most money figures render in sans. `DESIGN.md:19`. M
- **DES-5** About 64 raw `<button>` elements bypass the Button focus styles. M

### 3.12 Content, marketing and legal

- **MKT-1** (decision 10) "See what arrives tomorrow at 08:00". The digest cron runs at 04:00 Bangkok time. `src/lib/components/marketing/CloseCta.svelte:26`. S
- **MKT-2** The landing says failed alerts "fall back to the next channel". No fallback exists. `marketing/src/components/spine/Deliver.astro:44`. S
- **MKT-3** The marketing site has no privacy or terms links. `marketing/src/components/Footer.astro`. S
- **MKT-4** (decision 9) The marketing site has no social cards, structured data, robots file or sitemap, and its canonical points at the app domain. `marketing/src/layouts/BaseLayout.astro:18-35`. M
- **NEWS-2** (decision 11) The economic calendar is hardcoded to New York time and unlabelled on desktop. `src/routes/(app)/calendar/+page.svelte:289, 303`. M
- **NEWS-3** Two dead earnings-calendar code paths, while the live one shows empty company names. `gateway/src/routes/earnings-calendar.ts:97`. S
- **TIER-11** Telegram is missing from every pricing surface and from the product story. S

### 3.13 Observability

- **OBS-1** ✅ `/ops` reads cron stamps from KV, but stamps are now written to D1. The one cron-health surface is wrong. `gateway/src/routes/ops-stats.ts:65-76` vs `gateway/src/lib/schedule.ts:40-72`. S
- **OBS-2** Stripe webhook handler failures go to the console only. `gateway/src/routes/stripe.ts:192`. S
- **OBS-3** Sentry captures on hot paths have no cap. One outage can exhaust the monthly quota. `gateway/src/routes/warm.ts:199`. S
- **OBS-4** Finnhub budget exhaustion and provider outages are not alerted. M

### 3.14 Engineering foundation, repo and docs

- **CI-1** The Stripe webhook, the money path, has no tests. M
- **CI-2** ✅ `npm run typecheck` fails on a fresh clone because it skips `svelte-kit sync`. `package.json:14`. S
- **CI-3** Biome is configured but not installed, so it has never run. S
- **CI-5** The disabled Supabase CI job would validate nothing if re-enabled. Apply the migration files to an ephemeral Postgres instead. M
- **CI-6** Gateway deploys are manual and untagged. S
- **CI-7** There is no rollback runbook and no ops runbook. S
- **CI-8** The gateway has no tests and the test glob cannot see them. S
- **CI-13** The CI lane report lists six tests to write first, by risk. See `cicd.md`.
- **DEAD-1** ✅ About 15 dead modules, roughly 2,000 lines, including the old chart components and a Lit table. M
- **DEAD-2** ✅ Five runtime dependencies have no imports: `firebase`, `lit`, `class-variance-authority`, `@internationalized/date`, `@langchain/core`. S
- **DEAD-4** ✅ (decision 8) 4.8 MB of orphaned promo videos ship to production. S
- **DEAD-5** (decision 8) `mobile/` is 70 vendored tooling-docs files out of 94. S
- **HYG-1** ✅ (decision 15) `marketing/` builds with npm and commits `package-lock.json`, against the repo's pnpm-only rule. `marketing/vercel.json:3`. S
- **HYG-2** ✅ The secret checklist in `wrangler.jsonc` leaves out `ADMIN_USER_IDS` (the lane also reports `CRON_SECRET`). `wrangler.jsonc:102-110`. S
- **HYG-3** `.env.example` misses `PUBLIC_PUSH_UI_USER_IDS` and `PUBLIC_GSC_VERIFICATION` and lists a `STRIPE_PUBLISHABLE_KEY` that no code reads. Partly checked. S
- **HYG-4** ✅ `docs/issues/open-position-concurrency.md` still says the open path is unfixed (dated 2026-07). The RPC has shipped; only the fallback path is still non-atomic (see MON-7). S
- **HYG-5** ✅ 11 git author identities for about three people, and no `.mailmap`. S
- **HYG-6** ✅ 87 remote branches, 62 of them already merged. S

### 3.15 Copy and terminology

This section is mine. The Copy lane's agent died on the rate limit, so I ran a focused pass over the dictionary, the formatting code and the API error strings.

- **CUR-1** already covers the money copy. Eight places hardcode `currency: 'USD'` ✅: `src/lib/components/HoldingsTable.svelte:49`, `WalletSummary.svelte:12`, `SetBalanceForm.svelte:49`, `TradesTable.svelte:130`, `AnalyticsHero.svelte:39`, `src/lib/charts/ChartAnalyticsEquity.svelte:73`, `src/routes/(app)/account-balance/+page.svelte:41`, `src/routes/(app)/analytics/+page.svelte:134`.
- **COPY-1** ✅ Dates and numbers ignore the language setting in six places, although `src/lib/i18n/format.ts` says it exists to replace the hardcoded calls. `src/lib/charts/ChartIntradayHour.svelte:123,157`; `src/lib/components/EarningsWatcher.svelte:47`; `src/lib/components/StockStats.svelte:53`; `src/routes/(app)/analytics/+page.svelte:182`; `src/lib/export/pdf.ts:19`. S
- **COPY-2** ✅ The same thing is called "Holdings" and "positions". The dictionary uses "positions" ten times and "holdings" five: the Wallet header and the Analytics link say "Holdings", while pricing, the empty state, the chat and the landing say "positions". Pick one. `src/lib/i18n/en.json:44, 71-72, 140, 173-199`. S
- **COPY-3** ✅ API error copy has no convention. Capitalisation ("symbol required" against "Failed to create rule"), trailing periods ("Profile lookup failed, try again." against the rest) and phrasing ("symbol is required" against "symbol required") all vary. Some of these reach users as toasts. `src/routes/api`; `gateway/src/routes`. S
- **COPY-4** ✅ Tier names change case inside the dictionary: "Premium" 3 times and "premium" 3, "Investor" 3 and "investor" 3, "Free" once and "free" 8. `src/lib/i18n/en.json`. S
- Brand spelling is consistent (43 mentions, one spelling) and "Watchlist" is always one word (14 mentions).

Copy problems other lanes found, listed here so they get fixed in one sweep: TIER-6 ("one alert rule"), TIER-7 ("manual activation"), TIER-19 (FAQ says LINE needs Premium), MKT-1 ("tomorrow at 08:00"), MKT-2 ("fall back to the next channel"), NEWS-5 ("from Finnhub"), ONB-5 (contradictory empty states), SH-8 (static "Trader" label), AI-6 ("OpenRouter" as a label), OUT-3 (metric ids in subjects), OUT-14 (two Gmail identities).

## 4. P2 polish

**Account and auth**
- ACC-3 The three PDPA table lists (delete, admin delete, export) have drifted apart.
- ACC-4 Per-table delete errors are dropped silently.
- ACC-5 The signup OAuth callback lacks the token race guard the login callback has.
- ACC-6 The signup page is not in the Clerk-failure diagnostics.
- ACC-7 Sign-out lands on three different pages depending on where you start.
- ACC-8 Recovery cards are hardcoded English. (decision 2)
- ACC-9 The error page matches any error mentioning "clerk" as an ad-blocker problem.
- ACC-10 ✅ A dropped table, `rsi_cache`, is still in both delete lists.

**Alerts**
- ALR-9 Telegram-delivered alerts show no Telegram chip.
- ALR-10 The email channel can be selected but stays dead until a separate Settings toggle.
- ALR-11 Fundamentals rules on crypto symbols can never resolve.
- ALR-12 `line_logs` and `telegram_logs` are never pruned.
- ALR-13 Daily channel caps are per rule, so "1 a day" can be 3 a day.
- ALR-14 The BFF fundamentals path bypasses the LINE/Telegram ledgers. (decision 1)
- ALR-15 LINE and Telegram cards teach two different linking flows.
- ALR-16 Push dispatch drops overflow silently.
- ALR-17 No web push for fundamentals alerts.
- ALR-18 The economic email is lost permanently if the Resend budget is exhausted.

**Outbound messages**
- OUT-5 Telegram says "today" where email and LINE say "in the last 24 hours".
- OUT-6 The Telegram CTA is the bare homepage; the LINE CTA uses the apex host and pays a redirect.
- OUT-7 Stock volume is formatted with a dollar sign.
- OUT-8 Condition labels have no units ("> 3" for a 3% alert).
- OUT-9 No retry on a transient send failure.
- OUT-10 LINE and email use different brand teals.
- OUT-11 ✅ A dead duplicate `sendEconomicEmail` lives in `src/lib/email.ts`.
- OUT-12 The digest date stamp is UTC for Bangkok recipients.
- OUT-13 The alert-email "From" fallback is `onboarding@resend.dev`.
- OUT-14 Two personal Gmail addresses act as the company identity.
- OUT-15 A fake fallback bot name is shown if the Telegram env var is unset.

**Tiers**
- TIER-10 Yearly prices are shown two different ways.
- TIER-12 A Supabase blip makes the Worker treat a paying user as free.
- TIER-13 The alerts page falls back to a limit of 1; the free tier has 3.
- TIER-14 Client pages hand-copy the limit message.
- TIER-15 The chat budget response hardcodes 35 instead of the THB constant.
- TIER-16 `macd_signal` is in one metric enum but rejected by the shared parser.
- TIER-17 The in-app pricing page is hardcoded English. (decision 2)
- TIER-18 A downgraded user gets no "you are over the limit" message.
- TIER-20 Terms link prices to the FAQ instead of `/pricing`.
- TIER-21 The economic-alert free limit is hardcoded outside `tiers.ts`.

**Money**
- MON-12 Embedded quotes never carry the stale flag, so the "delayed" badge is dead on first load.
- MON-13 Buying more of a held symbol flashes a second row.
- MON-14 The close price differs between the Wallet and Dashboard pages.
- MON-15 Deleting a ledger entry does not recalculate, but the repair tool later does.
- MON-16 Users cannot delete a mistaken closed trade.
- MON-17 "Opened today" uses the UTC day.
- MON-18 A malformed currency PUT returns 500 instead of 400.
- MON-19 The analytics PDF hardcodes US date formatting.

**Security**
- SEC-12 ❌ The BFF test routes lack an admin pre-check. Reported as P0; the Worker's `adminOnly` blocks non-admins, so this is defence in depth only.
- SEC-14 `/charts-lab`, a dev page, is reachable by any signed-in user. (decision 8)
- SEC-15 A one-time admin migration endpoint is still mounted.
- SEC-16 No rate limit on the BFF's unauthenticated POST endpoints.
- SEC-17 No Sentry `beforeSend` scrubber on either runtime.
- SEC-18 Thirteen `@ts-nocheck` files switch off all type-checking. (decision 13) L
- SEC-20 `supabaseAdmin` silently falls back to the anon client if the key is missing.
- SEC-21 The subscription endpoint returns the raw exception to the client.
- SEC-22 The currency endpoint returns 403 where everything else returns 401.
- PRIV-2 The retention disclosure leaves out three prune rules.

**AI**
- AI-4 Chat thumbs-up/down is stored nowhere.
- AI-5 The bot's system prompt contradicts the plan matrix ("Investor unlimited").
- AI-6 "OpenRouter" is shown to users as a label.
- AI-7 Headline text enters prompts with no injection hardening.
- AI-8 The earnings AI preview fires a second toast.
- AI-10 A stale comment in `chat.ts` contradicts the request it sends.

**Gateway and BFF**
- API-8 `/stripe/webhook` parses JSON outside its try block.
- API-9 `purge-user` reports success when the D1 purge fails.
- API-10 `symbol-news` lacks the Finnhub key guard its siblings have.
- API-11 Nine copies of the symbol regex give nine different error responses.
- API-12 Small helpers are re-declared across route files.
- API-13 Some routes return 500 on malformed input where siblings return 400.
- API-14 `worker.ts` reads dynamic env at module scope.
- API-15 Duplicated Finnhub normalizer and Clerk email helper.
- API-16 ✅ Indentation glitches in `gateway/src/index.ts:255-292`.
- API-17 Stale "every 5 min" and "pre-open" comments.
- API-18 ✅ AGENTS.md lists `/quotes/batch` as demand-warm exempt; it is not.

**Schema**
- DB-3 Three tables have no code references.
- DB-4 No check compares the live schema with the migration files.
- DB-5 The migration ledger's gaps are undocumented, including the missing 029.
- DB-6 The notification prune queries have no supporting index.
- DB-7 Comments state a 60-second cache and a 50-symbol cap; the code says 1,800 and 40.
- DB-8 The push platform comment names values the code never writes.
- DB-9 Unbounded reads are silently capped by PostgREST.

**Client data layer**
- CLI-5 Three superseded fetchers have no consumers.
- CLI-6 The trade dialog fires a second quotes fetch per pick, outside the shared query.
- CLI-7 Provider caps mean the "limit 50" news query can never hold 50.
- CLI-8 Notification-preference toggles bypass the shared mutation helper.
- CLI-9 The notifications list swallows errors with no diagnostic.
- CLI-10 The sparkline key embeds the symbol array.
- CLI-11 The quotes cap sorts alphabetically, so holdings can be dropped first.
- CLI-12 Stale cadence comments contradict the constants.
- CLI-13 SSR prefetch stale-times differ from their client queries.
- CLI-14 A hand-rolled fallback duplicates `withFallback`.
- CLI-15 FMP and FRED fetches have no timeout.

**Charts**
- CHT-9 No "last known" indicator on a stale price.
- CHT-10 Switching range shows the old chart with no cue.
- CHT-11 Tick-table sorting is not keyboard-operable.
- CHT-12 Closes are unadjusted for dividends.
- CHT-13 The latest candle is tagged "Today" on closed days.
- CHT-14 Symbol case from the URL is rendered inconsistently.
- CHT-15 "5D" shows five daily bars instead of intraday.

**Navigation**
- SH-5 Page titles mix hardcoded English with translation keys. (decision 2)
- SH-6 The mobile header has no brand mark.
- SH-7 Nav links set no `aria-current`.
- SH-8 Every user sees a static "Trader" role label.
- SH-10 The Android gate copy markets an app that is no longer distributed.

**Design**
- DES-6 The `globals.css` header comment says emerald; the tokens are teal.
- DES-7 `DESIGN.md` specs do not match what is built.
- DES-8 The "Linked" badge uses a third green.
- DES-9 Dashboard labels come in 54 hand-typed variants.
- DES-10 `dark:` classes in app components can never fire.
- DES-11 The chat button's hover scale violates `DESIGN.md`.
- DES-12 Two table implementations with different density.
- DES-13 Some empty states are hardcoded English. (decision 2)

**Accessibility, PWA, performance**
- A11Y-2 Icon-only buttons use `title` instead of `aria-label`.
- A11Y-3 No skip-to-content link.
- A11Y-4 Loading states are silent to screen readers.
- A11Y-5 `<html lang="en">` is hardcoded.
- PWA-3 The manifest is minimal and its theme colour contradicts the app chrome.
- PERF-3 `qrcode` is statically imported into the settings chunk.
- PERF-4 `manualChunks` matches two libraries that are not dependencies.
- DEAD-7 Three unused shadcn component folders.
- DEAD-8 The PWA icon tooling has no script to run it.

**Onboarding**
- ONB-5 Empty states give contradictory instructions and have no button.
- ONB-6 LINE is never suggested during first run.
- ONB-7 The welcome splash plays on every reload. (decision 12)
- ONB-10 The first-run dialogs are hardcoded English. (decision 2)

**News and calendar**
- NEWS-4 ✅ `/news` uses limit 30 while the dashboard and banner share limit 50.
- NEWS-5 Copy says "from Finnhub"; the feed is Yahoo-first.
- NEWS-6 The "Breaking" banner has no recency threshold.
- NEWS-7 A fallback builds a wrong EDGAR URL.
- NEWS-8 Crypto symbols show an always-empty SEC filings tab.
- NEWS-9 News and calendar bodies are hardcoded English. (decision 2)
- NEWS-10 Provider normalizers are duplicated between BFF and Worker.
- NEWS-11 `docs/system-map.md` misstates which routes are browser-direct.

**Marketing**
- MKT-5 The marketing "Sign in" link goes to `/dashboard` instead of `/login`.

**Repo and docs**
- HYG-7 No LICENSE file.
- HYG-8 README drift: migrations "001 → 017", alerts "in-app, email and LINE", and a deploy command without the release stamp.
- HYG-9 `.gitignore` has two conflicting env blocks and dead TanStack Router entries.
- HYG-10 `.vercelignore` still uploads `gateway/`, `mobile/`, `app-native/`, `marketing/` and `scripts/` with every app deploy.
- HYG-11 `DESIGN.md`, `docs/DATA.md` and `docs/system-map.md` were last touched in August.
- HYG-13 ❌ Reported: AGENTS.md names a missing `.env.vercel`, and `.env.production` is tracked. Not a defect: `.env.vercel` is a gitignored local file that is simply not on this machine, and `.env.production` is tracked on purpose and holds only the public Sentry DSN.

**Observability and CI**
- OBS-7 Crypto is smoke-tested only during US market hours.
- OBS-8 The GitHub watchdogs have no failure alerting.
- OBS-10 The quota guard can silently do nothing.
- CI-9 Clerk allowed-origins is a manual step for every preview.
- CI-10 Nothing validates `wrangler.jsonc` in CI.
- CI-11 A stale cron comment sits in `wrangler.jsonc`.
- CI-12 `check`, `typecheck` and `check:watch` are near-duplicates.
- DEAD-3 Three dev dependencies are unused at the root.
- DEAD-6 `biome.json` ignores a folder that does not exist.

## 5. What is already solid

Do not "fix" these.

- **Gateway auth:** RS256 with an audience pin, key-rotation retry, a three-tier JWKS cache and a constant-time secret compare. The app-token system is mirrored byte-for-byte between BFF and Worker.
- **Webhook signatures:** LINE, Telegram and Stripe all verify over the raw body with constant-time compares.
- **Quote pipeline:** the three-tier cascade with per-asset TTLs and last-known fallback; the circuit breaker; the fixed quotes key; the hidden-tab polling policy.
- **Money primitives:** atomic `close_position`, `open_or_merge_position` and `adjust_cash`; idempotency keys on buy and on deposit/withdraw.
- **Data access:** the RLS end-state with deny-anon policies.
- **Auth loop defences:** the recovery component, the boot gate and the doubled callback deduper.
- **Admin gating:** `/ops` and the admin APIs; the Worker's `adminOnly`.
- **Failure UX:** the dashboard's degraded and breaker banners; analytics distinguishing "no data" from zero.
- **Cron design:** D1 stamps, widened windows and the exclusive heavy slot; `notifyOwner`.
- **Smoke tests:** they assert the auth boundary, not just liveness.
- **Shared config:** one tier matrix in `tiers.ts`, complete i18n dictionaries, one icon library, and a thorough `.env.example`.
- **Landing SEO:** Open Graph, Twitter card and JSON-LD on the app landing; robots and sitemap agree.
- **Chart engine:** `chartAction`, the virtualised tick table and the markers overlay.
- **Accessibility basics:** reduced motion respected, and dialogs get focus trapping from bits-ui.

## 6. Suggested order (revised after the owner interview)

1. **Hotfix PR 1 (app, deploys on merge).** ACC-1, MON-1, MON-2, MON-3, SEC-2 (BFF side), SEC-11, SEC-4, ALR-5, CLI-1.
2. **Hotfix PR 2 (Worker, manual deploy).** SEC-1, SEC-5 together with AI-1, API-2, SEC-2 (Worker side), ALR-1, ALR-20.
3. **Journal core.** The real-account model, which replaces MON-1 to MON-8, MON-11 and ONB-2. Then partial closes, notes and tags, CSV import, deleting a closed trade (MON-16) and the dashboard export. This needs one Supabase migration, which can also carry PRIV-3, SEC-19, DB-6 and DB-3.
4. **Pricing truth.** `tiers.ts` rewritten around the three caps, then every surface: TIER-5 to TIER-11, TIER-19, MKT-1, MKT-2, OUT-4.
5. **Journal coach.** The AI chat merges into it and the quotas are rewritten (TIER-3, AI-3 to AI-7).
6. **Alert reliability.** ALR-2, ALR-3, ALR-6, ALR-7, ALR-8, ALR-19, OBS-1 to OBS-4.
7. **English-only clean-up.** Remove the Thai dictionary and the switcher, and fix the docs (ONB-3). The hardcoded-English items (ACC-8, CHT-5, NEWS-9, TIER-17, SH-5, DES-13, ONB-10) close as "nothing to translate".
8. **Lean-up.** Chart lab, fragment endpoints, BFF twins, promo videos, `mobile/`, dead modules and dependencies (SEC-14, API-4 to API-7, MKT-6, DEAD-1, DEAD-2, DEAD-4, DEAD-5).
9. **Foundation.** CI-1, CI-2, CI-3, CI-5, CI-8, CI-13, HYG-2, HYG-4, the typed database layer (SEC-18), then branch cleanup (HYG-5, HYG-6).
10. **Polish.** Section 4, by theme.

Closed as not this round: MON-9 (fees), screenshots, broker auto-sync, and SET tickers (ONB-4 keeps only the copy that says "US stocks and crypto").

## 7. Lane status

| Lane | Status | Attempts |
|---|---|---|
| Auth and account lifecycle | Done | 1 |
| Alerts and notification channels | Done | 1 |
| Outbound message consistency | Done | 1 |
| Testing CI and releases | Done | 1 |
| Dead code and dependencies | Done | 1 |
| Onboarding and first-run | Done | 1 |
| Tiers limits paywall | Done | 1 |
| News calendars and research | Done | 1 |
| App shell and navigation | Done | 2 |
| Charts and stock page | Done | 2 |
| Client data layer | Done | 2 |
| Gateway API surface | Done | 2 |
| Data layer and schema | Done | 2 |
| BFF routes and server libs | Done | 2 |
| Marketing SEO and legal | Done | 2 |
| Portfolio trades analytics | Done | 2 |
| AI features cohesion | Done | 2 |
| Observability and reliability | Done | 2 |
| Performance accessibility PWA | Done | 2 |
| Design system consistency | Done | 2 |
| Security and privacy | Done | 3 |
| Repo hygiene docs config | Done | 2 |
| Copy and terminology | Agent died on the rate limit; covered by a focused pass of mine (3.15) | 1 |

Attempts above one are because the provider's rate limit killed the earlier run.

## 8. Bug sweep (2026-12-23): what happened to each finding

A second pass over `main` at `3f6d94c`: the P1 items above were re-checked against the code one by one, and five fresh hunts looked for new bugs. Every finding below marked fixed was read in code before the fix and, where the logic could be isolated, reproduced in a unit test first. The full reports are in `/private/var/folders/p2/hlnpqms17xng0x39xdtbmhxw0000gn/T/opencode/bug-sweep/`.

Not everything was reached: three lanes died on the plan's usage limit and produced nothing (quotes and warm; plans, AI and news; screens, design and CI). Those areas are **unverified**, not clean.

### 8.1 Fixed, waiting to be merged

| PR | Area | Items |
|---|---|---|
| #259 | App | ACC-3, ACC-4, SEC-3, SEC-9, SEC-14, SEC-15, SEC-19 (migration 036), SEC-21, SEC-22, MON-6, MON-18, the `update` action (any column could be rewritten and a negative quantity credited cash), the profile read and the Stripe abort in both erasure routes, the export's missing journal table, `ensurePreferences` insert race, BFF claim only on active rules, paged rules read, email HTML escaping (the AI briefing and every provider field), big-moves cron failing loudly, `fix-entry-prices` admin-only, the token cache across an account switch (10 tests), `sumClosedPnl` paging |
| #260 | Worker | API-1, API-8, API-9, OBS-1, OBS-2, SEC-3, the tier ceiling failing open, the `degraded` flag that could never fire, `/subscription` downgrading paying users to free, the 100-parameter D1 cliff (alert quotes and the economic dedupe), zero-price quote rows, claim only on active rules, push queued after a failed insert, paged rules read, failed rule delete reported as ok, wrong default preferences on a failed read, warm logging |
| #261 | Analytics | MATH-1 to MATH-8: the "1Y CAGR" sparkline was since inception; best/worst trade showed $0; Sharpe and volatility annualized with 252 for 7-day traders; a loss made with no capital left was dropped; "Total Return %" divided by lifetime deposits and was wrong on every range tab; alpha compared unlike figures; the equity digest stopped at 10,000 trades; the calculator printed the gross % as "Net %" |
| #262 | Journal | The conversion deleted the trades it could not convert, dropped screenshots, and had no defined order for fills with the same time. Edits migration 034 in place (not applied yet). |

Two migrations in #259 need the owner in the Supabase SQL editor: **035** (the consent ledger could not record Telegram) and **036** (Telegram link codes were not unique). Both are idempotent and each is covered by a PGlite test that reproduces the bug first. #260 needs a manual Worker deploy after merge.

### 8.2 Checked and not a bug

| ID | Why |
|---|---|
| ALR-6, alerts NEW-2, alerts NEW-3 | LINE links only after the toggle is on; Telegram links first and its toggle is disabled until linked. Each link function matches its own flow. Unifying the two flows is a UX choice for the owner, not a defect. |
| alert logic NEW-3 | A trigger inside the cooldown is suppressed on purpose. |
| CLI-6 | The dialog uses the shared quotes hook. |
| REV-5 | The journal classifies crypto by the `-USD` suffix, the same rule the app uses. |

### 8.3 Confirmed, still open

**Security and privacy** (next after the sweep): SEC-8 (no rate limit on keyless provider proxies), SEC-10 (support form has no rate limit), SEC-13 (test routes that send messages are GETs), SEC-16 (no rate limit or origin check on the Sentry tunnel and the report routes), SEC-18 (`@ts-nocheck` in the database layer), SEC-20 (falls back to the anon client when the service key is missing), ACC-11 (no Clerk `user.deleted` webhook), ACC-12 (the `['trades', symbol]` query key is not user-scoped), PRIV-1 and PRIV-2 (the privacy page is out of date), alerts NEW-5 (notifications are marked read after 7 days, undisclosed).

**Alerts**: ALR-2, ALR-3, ALR-4, ALR-7, ALR-8, ALR-9, ALR-10, ALR-11, ALR-12, ALR-13, ALR-14, ALR-15, ALR-16, ALR-17, ALR-18, ALR-19, alerts NEW-1 (one write per rule per run on the BFF), alerts NEW-4 (a one-shot rule is paused before it has delivered), alert logic NEW-4 (a `change_percent` rule keeps Friday's value as its baseline over the weekend and misses a gap at Monday's open).

**Money**: MON-4, MON-7, MON-8, MON-11, MON-12, MON-13, MON-14, MON-15, MON-16, MON-17, MON-19, ONB-2, money NEW-2 (deleting a closed trade does not reverse its cash), money NEW-3.

**Outbound**: OUT-2, OUT-3, OUT-5, OUT-6, OUT-7, OUT-8, OUT-9, OUT-10, OUT-12, OUT-15, OUT-16, outbound NEW-1, NEW-2, NEW-3. Two are the owner's: OUT-13 (set the verified sender once the Resend domain is verified) and OUT-14 (one support address).

**API and client**: API-3 (the trades read still answers an empty list), API-4, API-5, API-6, API-10, API-11, API-14, API-15, CLI-2, CLI-3, CLI-4, CLI-5, CLI-7, CLI-8, CLI-9, CLI-10, CLI-11, CLI-12, CLI-13, CLI-14, CLI-15, OBS-3, OBS-4, auth NEW-5 (the ops card only sees the 100 most recent Clerk users).

**Journal, before the journal API ships**: REV-3 (`setCash` and `recalculateCash` write the wallet directly and a journal RPC would overwrite them), REV-7 (the legacy open and close RPCs stay live after conversion and would create ghost positions).

### 8.4 Found while fixing, not in any report

- Fixed: the `update` action accepted any column, including `user_id`; the consent ledger never recorded Telegram and never read its insert error; the Worker's `degraded` flag was dead code; the strict plan lookup let a 401 through; the news-image proxy served SVG under the app's origin (script on `valphasignet.xyz` from a link); fills with the same timestamp replayed in random order inside one import; the hero sparkline divided by lifetime deposits.
- Open: MON-NEW-4. A crypto position bought through `open_or_merge_position` is stored as `stock` (migration 012 hardcodes it, and the buy route ignores the type the dialog sends). The AI chat prompt then labels it a stock. The rebuild only fixes rows it creates.

### 8.5 Definition change to know about

"Total Return %" on the analytics page is now the cash-flow-adjusted return of the period, the same figure CAGR, drawdown, Sharpe and the "Growth of 100" chart are built on. It equals the old figure whenever no money moved after the first deposit. It differs when it did: a deposit after a gain used to dilute the return, a withdrawal used to inflate it, withdrawing everything showed 0%, and every range tab divided one period's P&L by years of deposits.

### 8.6 The three lanes that had produced nothing (run 2026-12-23)

Quotes and warm; plans, AI and news; screens, design and CI. Same rule as above: each finding was read in code before anything was changed.

**Fixed in #260 (Worker)**: Q-1 (`fetchQuotes` had lost its `catch`, so a budget-DO restart answered 500 on `/quotes/batch` and opened the browser's circuit breaker for two minutes); Q-2 and Q-3 (three definitions of a crypto symbol, now one in `packages/shared/src/symbols.ts`); Q-5 (a websocket kept streaming a symbol after unsubscribe; tracked per socket now); Q-6 (the Yahoo crumb was discarded on any non-OK response); AI-9 (nothing wrote `cached_news`, so the daily briefing's headlines were absent or days old); OBS-5 (OpenRouter failures reported to Sentry); CI-2 and CI-8.

**Fixed in #264 (app)**: TIER-5, TIER-6, TIER-7, TIER-8, TIER-19; MKT-1, MKT-2, MKT-3, and the social tags of MKT-4; NEWS-2 to NEWS-7; Q-3 and Q-4 (app side); CHT-1 (today's candle opened at the first trade after page load); PERF-1 (chat panel loaded on first open); SH-1 (`/account-balance` is in the sidebar) and SH-3 (the FAQ too); ONB-4; ONB-3 (the system map only); OBS-5 (app side).

**Checked and not a defect**: AI-3 (`maxDuration` is not a SvelteKit export, and the project's crons already run 15 to 45 s with no duration set); NEWS-8; NEWS-9; CI-13; the canonical tag of the marketing site (it points at the primary landing on purpose).

**Still open, each needing a decision or a round of its own**

| Where | Items |
|---|---|
| Pricing truth (section 6, step 4) | TIER-3 (only `aiChat` and the ฿ budget are metered; the other three AI quotas exist in the matrix and nowhere else), TIER-9 |
| Design system round | DES-1 (no positive or negative token; 56 hand-typed colour classes; DESIGN.md and the code disagree on the colour), DES-2, DES-3, DES-4, DES-5 (69 raw buttons with no focus ring) |
| Owner: brand colour | A11Y-1. Teal `--primary` on white is 2.49:1, below AA for link text. Fixing it changes the brand teal. |
| Journal round | ONB-1 (no first-run guidance), ONB-2 |
| Process, owner's call | CI-1 (no Stripe webhook tests), CI-3 (the biome config never runs), CI-5 (the Supabase job is skipped by design), CI-6 (no Worker deploy workflow), CI-7 (no runbook), PWA-1, PWA-2 (the install prompt is owner-only by decision), NEWS-10 (three copies of the news normalizers), the other half of SH-1 (`/monitor` stays unlinked) |

Not covered by a test: Q-5. The Worker has no runtime harness for a Durable Object; the change is verified by typecheck, a dry-run bundle and by reading.
