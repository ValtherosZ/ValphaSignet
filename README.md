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

- **Real-time tracking** — L1/L2/L3 quote cascade (edge cache → D1 → Finnhub DO-gated), live P&L, cost basis, trade markers.
- **Analytics** — Sharpe, max drawdown, CAGR, win rate, profit factor, alpha vs SPY, equity & drawdown charts.
- **AI insights** — explains why a stock moved (OpenRouter, model fallback chain).
- **Multi-channel alerts** — price / RSI / big-move alerts via in-app, email, and LINE (Flex Bubble with sparkline).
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
supabase/     # Postgres migrations (001 → 015)
mobile/       # ReactLynx (Lynx + Rspeedy) app — scaffold, pre-development
marketing/    # Standalone Astro marketing site — static Vercel project
engine/       # Decommissioned Rust + Axum crate — see engine/README.md
```

> `engine/` is **decommissioned**, superseded by the Worker gateway. It is kept
> for reference only and is no longer built or deployed.

## Deploy

- **App**: Vercel auto-deploys from `main`. Live: [valphasignet.xyz](https://valphasignet.xyz).
- **Marketing**: Vercel project rooted at `marketing/`; previews are generated from pull requests.
- **Gateway**: `npx wrangler deploy` (deploys `valphasignet-gateway`).

## Further reading

- **[AGENTS.md](./AGENTS.md)** — full build & deploy guide, gateway/app architecture, env vars, gotchas.
- **[DESIGN.md](./DESIGN.md)** — design system (colors, typography, components, motion).
