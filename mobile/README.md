## ValphaSignet Mobile (ReactLynx)

Cross-platform mobile client built with [ReactLynx](https://lynxjs.org) + Rspeedy, talking to the same Cloudflare Worker gateway as the web app.

## Getting Started

First, install the dependencies:

```bash
pnpm install
```

Then, run the development server:

```bash
pnpm run dev
```

Scan the QRCode in the terminal with the LynxExplorer App to see the result.

## Status

**Phase M1 (skeleton)** — entry (`src/index.tsx` via `root.render`), branded dark home screen (`src/App.tsx`), live gateway health check (`src/lib/gateway.ts` → public `/healthz`, no auth), `rpx`-based styles (`src/app.css`).

Next phases: sign-in (Clerk web flow), live quotes watchlist, portfolio & P&L, alerts + LINE delivery.

## Conventions

- All data access goes through the Worker gateway (`GATEWAY_URL` in `src/lib/gateway.ts`); authed routes need the Clerk token flow (M2).
- Fetch runs on the **background thread** — helpers that call it carry the `'background only'` directive.
- `rpx` units everywhere (750rpx = screen width); no `text-transform` in CSS (unsupported by the Lynx template encoder).
- Lint: `pnpm run check` (Biome, scoped to `src/` — `.agents/` vendored files are pre-existing).
