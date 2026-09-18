# Retention Schedule — ValphaSignet

> PDPA s.25: personal data shall be kept no longer than necessary for the purpose.
> Last updated: 2026-09-18. Target state — checkmarks indicate implemented.

## Auto-pruned (already running)

| Store | Table | Retention | Mechanism |
|---|---|---|---|
| D1 | `warm_runs` | 7 days | Daily prune 03:00 UTC (`gateway/src/lib/schedule.ts` → `tickDailyPrune`) |
| D1 | `ai_insights` | 7 days | Same prune |
| D1 | `economic_alerts_sent` | 30 days | Same prune (contains user_id) |
| D1 | `cached_news` junk categories | 1 day | Same prune |
| KV | market-data keys | 5s–30d per key | `expirationTtl` |
| Supabase | `notifications` | read >90d, unread >30d | Daily prune (`supabase-rest.ts` pruneNotifications) |
| Supabase | `ai_usage_daily` | 7 days | Opportunistic delete on write |
| Supabase | `ai_rate_windows` | 1 hour | Same |
| Supabase | `pending_link_code` | ~10 minutes | Link-code expiry |

## New retention jobs (this PDPA pass)

| Store | Table | Retention | Mechanism |
|---|---|---|---|
| Supabase | `email_logs` | 90 days | Daily prune job |
| Supabase | `ai_user_usage` | 1 year | Daily prune job |

## Kept while the account exists (deleted on account deletion)

`user_profiles`, `assets`, `closed_trades`, `wallet_settings`, `balance_entries`,
`trade_journal`, `watchlist`, `alert_rules`, `strategies`, `rsi_cache`,
`user_notification_preferences`, `notifications` (also pruned above), `consent_log` (kept 3y after account deletion as proof of consent — see note), `ai_usage_daily`/`ai_user_usage`/`ai_rate_windows` (also pruned above).

**Basis:** these serve the user's live features (contract, s.28). The user may also self-delete earlier:
- "Reset Data" — deletes trades, positions, balance entries (cash kept)
- Per-item deletes for trades/entries/strategies/watchlist/alert rules
- LINE unlink; "Clear chat history" (localStorage)

## Consent log — special rule

`consent_log` rows are the controller's proof of consent (PDPA s.19 — burden of proof).
Retain **3 years after account deletion** (aligned with the maximum administrative
fine limitation period under Thai law), then purge. Email/line opt-outs retained as
suppression evidence.

## Account deletion cascade (right to erasure, s.36)

Order: Clerk user delete → Supabase user rows (all tables above) → D1
`economic_alerts_sent` → confirm counts. Tolerates the lazy-profile case (Clerk
account with zero Supabase rows). Export offered before deletion.
