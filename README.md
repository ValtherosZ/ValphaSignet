# ValphaSignet

Precision portfolio tracking for retail traders — real-time quotes, AI market
insights, and instant alerts across in-app, email, and LINE. Live at
**[valphasignet.xyz](https://valphasignet.xyz)**.

## Stack

| Layer | Tech |
|------|------|
| Frontend | SvelteKit (Svelte 5 runes) → Vercel (Hobby, region `sin1`) |
| Gateway | Cloudflare Worker (`valphasignet-gateway`) — Hono + D1 + Durable Objects + KV + Workers AI |
| Auth | Clerk (RS256 JWT, custom domain `clerk.valphasignet.xyz`) |
| Database | Supabase (PostgreSQL, region `ap-southeast-1`), server-side only (`supabaseAdmin`) |
| Market data | Finnhub (quotes), Yahoo (crypto + history), TradingView (screener), OpenRouter (AI insights), FMP (company profiles → sector/industry) |

## Features

- **Real-time tracking** — L1/L2/L3 quote cascade (edge cache → D1 → Finnhub DO-gated), live P&L, cost basis, trade markers. Brand logos everywhere (TradingView CDN for stocks, self-hosted set for crypto).
- **Analytics** — Sharpe, max drawdown, CAGR, win rate, profit factor, alpha vs SPY, equity & drawdown charts, sector performance donut.
- **AI insights** — explains why a stock moved (OpenRouter, model fallback chain) — surfaced in notifications as the "Likely:" line.
- **Multi-channel alerts** — price / RSI / big-move alerts via in-app, email, and LINE (Flex Bubble with sparkline). Notification cards record the rule, price + delta, AI one-liner, and delivery channels.
- **Daily AI digest** — end-of-day market briefing emailed to your portfolio.
- **Surfaces** — Dashboard, Analytics, Watchlist, Trade History, News, Calendar, Alerts, Calculator, Wallet, Notifications, per-symbol stock page.

## Commands

```bash
pnpm install          # install deps
pnpm dev              # vite dev (app)
pnpm build            # vite build
pnpm preview          # vite preview
pnpm check            # svelte-kit sync && svelte-check
pnpm typecheck        # svelte-check only (slow ~2-5 min)
pnpm test             # node --experimental-strip-types --test "src/**/*.test.ts"

# Gateway (Cloudflare Worker — picks up wrangler.jsonc)
npx wrangler deploy
npx wrangler d1 execute valphasignet --remote --command "SELECT ..."
```

App deploy is automatic: `git push origin main` triggers Vercel.

## Repo layout

```
src/          # SvelteKit app (routes, lib, components)
gateway/      # Cloudflare Worker edge gateway (Hono + D1 + DO + KV)
supabase/     # Postgres migrations (001 → 017)
mobile/       # ReactLynx (Lynx + Rspeedy) app — scaffold, pre-development
marketing/    # Standalone Astro marketing site — static Vercel project
              # (the primary landing is the in-app SvelteKit route `/`;
              #  marketing/ is the secondary static surface)
```

## Deploy

- **App**: Vercel auto-deploys from `main`. Live: [valphasignet.xyz](https://valphasignet.xyz).
- **Marketing**: Vercel project rooted at `marketing/`; previews are generated from pull requests.
- **Gateway**: `npx wrangler deploy` (deploys `valphasignet-gateway`).

## Scheduling & crons

Vercel is on the **Hobby plan: crons run at most once per day** and are
delayable/skippable. The `vercel.json` entries are therefore daily seeds —
the gateway Worker's every-minute cron is the real scheduler
(`gateway/src/lib/schedule.ts`): it re-drives `evaluate-alerts` every 10 min,
keeps Vercel functions warm, and backstops the daily digest.

> **Digest reliability note (2026-10):** the Vercel `daily-digest` cron
> (21:00 UTC) missed 5/5 weekdays Oct 19–23. The Worker's `tickDigestCatchup`
> (21:25–21:40 UTC window, per-user per-day dedupe in the route) is the
> **primary** digest path and delivered all 16 digests each day. Evidence:
> D1 `cron_stamps` (`digest-catchup`, `quota:digest-miss:*`) + Supabase
> `notifications` (type `daily_digest`). Keep the Vercel cron entry as
> redundancy, but treat the Worker ping as the source of truth.

## Further reading

- **[AGENTS.md](./AGENTS.md)** — full build & deploy guide, gateway/app architecture, env vars, gotchas.
- **[docs/system-map.md](./docs/system-map.md)** — canonical runtime, route, ownership, and deployment map.
- **[DESIGN.md](./DESIGN.md)** — design system (colors, typography, components, motion).
