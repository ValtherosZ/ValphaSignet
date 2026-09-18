# PDPA Data Inventory (ROPA) — ValphaSignet

> Record of Processing Activities under Thailand's Personal Data Protection Act B.E. 2562 (2019).
> Last updated: 2026-09-18. Maintained by the data controller (see `breach-response.md` for contacts).
>
> `user_id` everywhere = Clerk `sub` (`user_…`, TEXT) — see `docs/DATA.md` and migration `005_user_id_text.sql`.

## 1. Controller identity

| Field | Value |
|---|---|
| Data controller | ValphaSignet (sole operator) |
| Contact | privacy@valphasignet.xyz (or the /support channel) |
| DPO | Not appointed — app processes non-sensitive personal data, not large-scale; PDPA s.41 threshold not met. Contact channel published instead. |

## 2. Processing activities

| # | Activity | Data categories | Lawful basis (PDPA) | Storage | Recipients | Retention |
|---|---|---|---|---|---|---|
| 1 | Account creation & authentication | Email, OAuth identity (LINE/Google), userId, session JWTs | s.19 consent (signup acceptance) + s.28 contract | Clerk (US) | Clerk | While account exists |
| 2 | Profile provisioning | user_id, cached email, subscription_status | s.28 contract | Supabase `user_profiles` | — | While account exists |
| 3 | Portfolio tracking | Positions (symbol, qty, avg cost, stops/targets, notes), closed trades (entry/exit price, PnL), cash balance, balance ledger | s.19 consent (user enters data voluntarily) + s.28 contract | Supabase `assets`, `closed_trades`, `wallet_settings`, `balance_entries` | — | Until user deletes (Reset Data / item delete) or account deletion |
| 4 | Trade journal | Notes, tags, **emotion** enum, lesson_learned, rating | s.19 consent | Supabase `trade_journal` | — | Until user deletes or account deletion |
| 5 | Watchlist & alerts | Symbols, notes, alert rules (metric/operator/threshold/channels), trigger history | s.28 contract | Supabase `watchlist`, `alert_rules`, `notifications` | — | Notifications: read >90d / unread >30d (auto-prune); rules until deleted |
| 6 | Alert delivery — email | Email address, symbol, price, AI insight text | s.19 consent (email_enabled opt-in, timestamped in `consent_log`) | Supabase `user_notification_preferences`, `email_logs` | Resend (US) | email_logs: 90d (new) |
| 7 | Alert delivery — LINE | LINE userId, symbol, prices, AI insight, 5 anonymous price points (sparkline) | s.19 consent (active LINE link) | Supabase `user_notification_preferences` | LINE Corp (JP/TH), QuickChart.io (prices only) | Link until unlinked |
| 8 | AI chat | Portfolio context (holdings, watchlist, recent trades, alerts), chat messages (last 50, client-side only). **No name/email/userId in prompts** | s.19 consent (usage of feature) + s.28 contract | localStorage `vsl-chat-${userId}` + Vercel AI Gateway (US) session | Vercel AI Gateway (US) | localStorage until cleared; no server-side transcript |
| 9 | AI alert insights | Symbol, price/change, 5 public headlines | s.28 contract | OpenRouter (US) — no user identifiers | OpenRouter | N/A (no user data stored) |
| 10 | Usage metering & quotas | user_id, feature, counts, token/cost ledger, rate windows | s.6(f)-style legitimate interest (service integrity, abuse prevention) | Supabase `ai_usage_daily`, `ai_user_usage`, `ai_rate_windows` | — | daily >7d, windows >1h, usage ledger 1y (new) |
| 11 | Subscriptions | stripe_customer_id, stripe_subscription_id, tier, email (prefill) | s.28 contract | Supabase `user_profiles`; Stripe (US) | Stripe | While account exists |
| 12 | Economic event alerts dedup | user_id × event_key × channel | s.28 contract | Cloudflare D1 `economic_alerts_sent` | — | 30d (auto-prune) |
| 13 | Rate limiting & security | Per-user rate-limit key `u:${sub}`, per-IP key, CSP reports, client errors (no userId/IP logged by app code) | s.6(f) legitimate interest (security) | Cloudflare (edge, transient), Vercel logs | — | Transient / platform TTL |
| 14 | Client-side preferences | Language/theme cookies, chat widget position, alert-dismissal sets | s.6(f) (functional, non-essential, user-controllable) | Browser cookies/localStorage | — | Until cleared by user |

## 3. Data NOT collected

- Real name, address, phone, national ID, birthdate (held only by Clerk if the user provides them there; the app reads **email + userId only**)
- No analytics/tracking cookies, no ad networks, no third-party trackers (CSP-enforced)
- IP addresses: processed transiently by Vercel/Cloudflare (platform logs, rate limiting) — never stored in app databases

## 4. Sensitive data assessment (PDPA s.4/s.26)

Financial portfolio data and the trade-journal `emotion` field are **not "sensitive personal data"** under Thai PDPA (which covers race, ethnicity, political opinion, religious belief, health, sex, criminal record, trade union, genetic/biometric data). They are regular personal data processed under the bases above. If journal "emotion" were ever repurposed for health-adjacent profiling, this assessment must be redone.

## 5. Known gaps & status

| Gap | Status |
|---|---|
| Privacy policy / terms pages | Built (`/privacy`, `/terms`) — register in Clerk Legal URLs |
| Account deletion (right to erasure, s.36) | `/api/account/delete` endpoint |
| Data export (s.30 access / s.33 portability) | `/api/account/export` endpoint |
| Consent records (s.19 burden of proof) | `consent_log` table (migration 023) |
| PII in observability logs | Scrubbed (userId/lineUserId removed) |
| Admin test endpoints unprotected | ADMIN_USER_IDS enforced |
| Indefinite retention tables | Retention jobs added (see `retention-schedule.md`) |
