# ValphaSignet — Data Structure Reference

Canonical map of every data store: **Supabase Postgres** (source of truth for user data), **Cloudflare D1** (Worker caches/telemetry), and the **TypeScript types** that bridge them to the UI.

> Conventions
> - `user_id` is the **Clerk `sub`** (`user_…`, TEXT) everywhere — migration `005_user_id_text.sql` converted the original UUID columns.
> - Wire shapes (BFF/Worker JSON) keep **snake_case** = DB columns; UI types are camelCase (`src/lib/db/types.ts`).
> - Tier limits: `Infinity` serializes as `null` on the wire (`TierLimits`), null = unlimited.

---

## 1. Entity Relationship (Supabase, user-data cluster)

```mermaid
erDiagram
    user_profiles ||--o{ watchlist : "user_id"
    user_profiles ||--o{ alert_rules : "user_id"
    user_profiles ||--o{ assets : "user_id"
    user_profiles ||--o{ notifications : "user_id"
    user_profiles ||--o{ balance_entries : "user_id"
    user_profiles ||--o{ trade_journal : "user_id"
    user_profiles ||--o{ strategies : "user_id"
    user_profiles ||--o{ email_logs : "user_id"
    user_profiles ||--|| user_notification_preferences : "user_id"
    user_profiles ||--|| wallet_settings : "user_id"
    user_profiles ||--o{ rsi_cache : "user_id"

    assets ||--o{ closed_trades : "asset_id ON DELETE SET NULL"
    closed_trades ||--o{ trade_journal : "closed_trade_id ON DELETE CASCADE"
    alert_rules ||--o{ notifications : "alert_rule_id ON DELETE CASCADE"
    alert_rules ||--o{ email_logs : "alert_rule_id ON DELETE CASCADE"

    user_profiles {
        text user_id PK "Clerk sub"
        text email "cached from Clerk"
        subscription_status subscription_status "free|premium|investor (016)"
        text stripe_customer_id "016, set by webhook"
        text stripe_subscription_id "016, set by webhook"
    }
    watchlist {
        uuid id PK
        text user_id FK
        text symbol "UNIQUE(user_id, symbol)"
        int sort_order
    }
    alert_rules {
        uuid id PK
        text user_id FK
        alert_metric metric
        alert_operator operator
        float threshold
        alert_channel_arr channels
        float last_evaluated_value "014, crossing seeds"
    }
    assets {
        uuid id PK
        text user_id FK
        text symbol "UNIQUE(user_id, symbol, is_active)"
        numeric quantity
        numeric average_cost
        asset_type asset_type
        bool is_active
    }
    closed_trades {
        uuid id PK
        uuid asset_id FK
        numeric pnl
        numeric pnl_percent
    }
    notifications {
        uuid id PK
        uuid alert_rule_id FK
        text type "014: smart|economic|…"
        text severity "014: info|critical|…"
        bool is_read
        text condition "017: human rule label e.g. '>= 178'"
        float delta_value "017: abs price change at fire time"
        float delta_percent "017: % change at fire time"
        text_array channels "017: delivered channels (in_app/line/email)"
        text insight "017: AI one-liner ('Likely:' line)"
    }
```

**Stripe → tier lifecycle:** Checkout sets `client_reference_id`/`subscription_data.metadata.userId` → Worker webhook `/stripe/webhook` resolves user by `stripe_customer_id` (fallback: metadata) → writes `subscription_status` + ids on `user_profiles`. Cancel = portal (`bpc_…`, at period end) → `customer.subscription.deleted` → status `free`.

---

## 2. Supabase tables (source of truth)

| Table | Migration | Key columns / constraints | Written by | Read by | Notes |
|---|---|---|---|---|---|
| `user_profiles` | 008, 016, 015 | PK `user_id` (TEXT); enum `subscription_status` (free/premium/**investor**); partial idx on premium; idx `stripe_customer_id` | Stripe webhook (Worker), signup | `/subscription` (Worker), tier gates BFF + Worker, crons | Tier source of truth |
| `watchlist` | 003 | UNIQUE(`user_id`,`symbol`); idx (`user_id`,`sort_order`) | Worker writes + BFF fallback | Worker `/watchlist` | sort_order = max+1 append; reorder rewrites indices |
| `alert_rules` | 001, 014 | enums metric/operator; `channels alert_channel[]`; CHECK cooldown ≥ 1; `last_evaluated_value` (crossing seed) | Worker writes + BFF fallback; alert-check cron (claim PATCH) | Worker `/alert-rules`, alert crons | `tryClaimRule` atomic dedup |
| `assets` | 001, 005 | UNIQUE(`user_id`,`symbol`,`is_active`); NUMERIC(18,4) qty/cost | `/api/assets` (RPC `open_or_merge_position`, 012) | dashboard, equity, warm (held symbols) | `asset_type`: stock/crypto/etf/forex |
| `closed_trades` | 001, 003(+screenshot_url) | FK `asset_id` SET NULL; idx (`user_id`,`closed_at` DESC) | RPC `close_position` (012) | `/trades` (200 cap), `/equity` (10k cap, ASC) | pnl + pnl_percent |
| `strategies` | 001 | idx user | `/api/assets` actions | dashboard grouping | seeded 3 defaults |
| `trade_journal` | 003 | FK `closed_trade_id` CASCADE; emotion CHECK; rating 1–5 | journal UI | trade-history | tags TEXT[] |
| `notifications` | 001, 014, 017 | FK `alert_rule_id` CASCADE; idx (`user_id`,`is_read`,`created_at` DESC); 017 adds `condition`,`delta_value`,`delta_percent`,`channels[]`,`insight` (mock-parity card fields — all nullable/defaulted) | alert-check (Worker), big-moves, economic-check | Worker `/notifications` (cap 50), NotificationCard | **Pruned**: read>90d / unread>30d (03:00 UTC) |
| `balance_entries` | 004 | type CHECK (deposit/withdrawal/trade_pnl/manual/adjustment) | wallet UI | `/equity` (10k cap, ASC) | equity curve inputs |
| `wallet_settings` | 001 | UNIQUE user; default cash 50000 | wallet UI | `/api/assets` | updated_at trigger |
| `user_notification_preferences` | 011, 012 | PK user; `line_user_id` UNIQUE (partial); `pending_link_code` + expiry | LINE link flow (`/api/line/webhook`) | alert crons (channel gates), Worker economic-check | email_enabled / email_digest_enabled (012) |
| `email_logs` | 008 | FK rule CASCADE; status sent/failed/queued | email-push (Worker), daily digest | cooldown checks (`wasEmailedToday`) | 6h email channel cooldown ledger |
| `rsi_cache` | 009 | (user_id, symbol, period) effective key; period 2–100; signal CHECK; series JSONB | RSI compute | alert metric `rsi` | per-user indicator cache |
| `fundamental_data` | 001 | idx (symbol, recorded_at DESC); ~25 indicator cols | FMP/cron refresh | `/api/fundamentals` (dead — 0 callers), health-score (dead) | latest-per-symbol via DESC+first-wins Map |
| `price_history` | 001 | idx (symbol, recorded_at DESC); partition hint | Worker `recordPricesToSupabase` (5-min cron) | `/api/price-history` sparklines | global per-symbol, not per-user |
| `cached_quotes` / `cached_news` / `cached_sectors` | 003/010/013 | PK symbol / category / id=1 | warm crons | `/api/market-news` L2 | Supabase-side cache layer (Worker D1 mirrors — see §3) |

**RLS:** `deny_anon` on all user tables (007 per-user policies; 008/011 explicit denies). All app access is service-role (server-only `supabaseAdmin`), so RLS is defense-in-depth.

**RPCs (012):** `close_position(p_asset_id, p_exit_price, p_user_id)` → creates closed_trade + deactivates asset atomically; `open_or_merge_position(...)` → merge or insert. Code falls back to multi-step if absent.

---

## 3. Worker D1 tables (`gateway/migrations/0001–0010`)

| Table | Purpose | Key | Retention |
|---|---|---|---|
| `cached_quotes` | L2 quote cache (30s open / 6h closed TTL) | PK `symbol` | upsert in place |
| `cached_news` | category news blobs (5-min TTL) | PK `category` | allowlist-pruned daily |
| `cached_symbol_news` | company news (5-min TTL) | PK (symbol, day) | bounded by symbol space |
| `cached_sectors` | sector heatmap blob (60s) | PK `id=1` | single row |
| `cached_history` | Yahoo OHLCV (range/interval whitelisted) | (symbol, range, interval) | upsert |
| `economic_events` | Forex Factory weekly blob | `id=1` | single row |
| `economic_alerts_sent` | econ-alert dedup (event_key, user) | — | pruned 30d |
| `warm_runs` | warm telemetry (1 row/min) | autoincrement | pruned 7d |
| `ai_insights` | Llama/Nemotron cache (hour/day buckets) | (cache_key, model) | pruned 7d |
| `yahoo_crumb` | Yahoo crumb/cookie (6h TTL) | `id=1` | single row |
| `symbol_logoids` | TradingView logo slug (permanent) | PK `symbol` | `logoid=''` = cached-miss sentinel |

Cascade: L1 edge cache (10s) → L2 D1 → L3 provider (Finnhub via budget DO). Daily 03:00 UTC `pruneD1` + Supabase notification prune.

---

## 4. TypeScript type map

| Layer | File | Shape |
|---|---|---|
| DB rows / wire | `src/lib/db/types.ts` | `Asset`, `ClosedTrade`, `WatchlistRow`, `AlertRule`, `Notification`, `SubscriptionStatus`… |
| Wire (Worker) | `gateway/src/env.ts` | `CachedQuote` (snake_case = D1), `NewsItem`, `AuthContext` |
| Worker REST rows | `gateway/src/lib/supabase-rest.ts` | `AlertRuleRow` (cron), `UserAlertRuleRow`, `WatchlistRow` — must mirror BFF selects column-for-column |
| Tier limits | `gateway/src/lib/tiers.ts` + `/subscription` response | `TierLimits` {positions, watchlist, alertRules} — null = ∞ |
| Client queries | `src/lib/queries/*.svelte.ts` | camelCase UI shapes (`Quote`, `EquityTrade` Pick<…>) |

**Known intentional divergences:** wire snake_case vs UI camelCase (`EngineQuoteWire`→`Quote`); equity payloads are 3-column Picks (`closed_at,pnl,symbol`) to cap size; `Infinity`→`null` for limits.

**Dead code note:** `/api/fundamentals` + `/api/health-score` have zero client callers (verified this session) — candidates for removal.
