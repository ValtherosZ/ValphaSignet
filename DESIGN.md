# ValphaSignet Design System

## Brand
- **Product:** Stock trading dashboard for retail investors
- **Voice:** Calm, direct, no hype. Say what it does.
- **Anti-references:** Purple gradients. "Boost your productivity." Generic SaaS. AI-generated decorative elements.
- **In use (landing):** glassmorphism (`.glass-card`), subtle radial-gradient glows behind hero/CTA/security sections, and animated gradient text. Kept restrained — no heavy blur orbs or decorative loops on data UI.

## Colors
Two surfaces, each with its own token set: `dashboard-theme` (app) and `landing-theme` (marketing). Both share a teal + amber palette; all tokens are oklch.

- **Primary:** Teal — `#14b8a6` (`oklch(0.69 0.12 184)`, teal-400). Token: `--primary` (dashboard) / `--ls-brand-primary` (landing).
- **Accent:** Amber (gold) — `#FFAA00` (`oklch(0.80 0.16 75)`). Token: `--accent` (dashboard) / `--ls-brand-secondary` (landing).
- **Backgrounds:** Dashboard is warm light only — `oklch(0.97 0.004 75)`. The landing ships BOTH light (`#faf9f7`) and dark (`#0d0d0d`) modes behind the `vs_theme` cookie toggle (#36); dark mode re-maps the `--ls-*` semantic layer without changing roles (teal still = action/gain, amber still = attention).
- **Text:** `#1a1a1a` (landing primary), `rgba(0,0,0,0.65)` (secondary), `rgba(0,0,0,0.4)` (muted); dark inverts via `--ls-content-*`.
- **Positive:** teal `#14b8a6` (`--ls-status-positive`) | **Negative:** red `#ef4444` (`--ls-status-negative`).

## Typography
- **Fonts:** one pair across both surfaces — **Geist** (`--font-sans`, `--ls-font-display`, `--ls-font-body`) + **Geist Mono** (`--font-mono`, used for tabular financial figures via `.num` and machine labels via `.label`).
  - Historical note: the landing originally shipped Space Grotesk (display) + Outfit (body); retired in favor of Geist for funnel continuity (landing → login → dashboard = one typeface).
- **Headings:** `font-bold`, tracking-tight
  - H1: `text-3xl md:text-4xl lg:text-5xl`
  - H2: `text-2xl md:text-3xl`
- **Body:** `text-base md:text-lg`, `leading-relaxed`
- **Labels:** `text-xs`, `uppercase`, `tracking-wider`, `font-medium`
- **Rule:** Minimum 1.25 ratio between heading and body sizes

## Spacing
- **Sections:** `py-16 md:py-24` base, vary by ±4px between sections for rhythm
- **Container:** `max-w-6xl mx-auto px-4 sm:px-6`
- **Card padding:** `p-6`
- **Grid gap:** `gap-12 md:gap-16`

## Components
- **Buttons:** dashboard — `rounded-lg`, teal primary, outline secondary. Landing — `.ls-btn` pill (`.ls-btn-primary` uses the teal gradient, `.ls-btn-secondary` outline).
- **Cards:** dashboard — `rounded-xl`, `border border-gray-200`, `shadow-sm` max. Landing — `.glass-card` (`backdrop-filter: blur(20px)`, `--ls-card`), with a `translateY(-10px)` hover lift. (Glassmorphism is intentionally scoped to the landing only.)
- **Table:** No card wrapper, clean rows with `border-b border-gray-100`

## Charts
- **Two-engine rule:** financial time-series (candles, equity, drawdown) use lightweight-charts v5 via `LightweightChart.svelte`/`chartAction` — transparent bg, themed via `--lc-*` tokens from the scoped container. Everything else (donuts, bars, lines, areas) uses **@tanstack/charts** (`defineChart` + marks) with the shadcn `ui/chart` container where CSS-var theming is needed. Never the reverse.
- **TanStack specifics:** `@tanstack/charts` is exact-pinned and pre-1.0 — API churn risk on upgrades. SVG mark attributes don't resolve CSS `var()`: resolve colors at the scoped container via `resolveCssVar` (see `TanStackCandlestick`, `ShadcnLineChart`). Donuts = `pie()` transform + `polar` `radialArc` (62% inner radius, 0.015 rad gaps, 4px corners); streaming updates rely on `$derived` definitions + keyed reconcile.
- **Naming:** chart components live in `src/lib/charts/` prefixed `Chart*` (ChartAnalyticsEquity, ChartAllocationDonut, ChartWatchlistBars).
- **Palette:** slices/series pull `var(--chart-N)` by position; overlays that denote "benchmark" are always amber `#f59e0b`; drawdown/underwater always red `#ef4444` with the price axis pinned to the full −100…0 band. Up/down roles match the landing (`--lc-up/down` ≡ `--ls-status-positive/negative`: teal `#14b8a6`, red `#ef4444`).
- **Equity vs benchmark:** benchmark draws on its own invisible price scale (base 100) — compare shapes, crosshair readout carries exact values.
- **Allocation:** asset class is derived client-side by symbol heuristic (`*-USD` → crypto, curated ETF list → ETFs, else stock) — holdings carry no asset-class field. Donut center shows invested total; legend lists weight %.
- **Sparklines:** hand-rolled SVG (`Sparkline.svelte`) — no chart lib, no axes.
- **Landing mocks:** marketing charts are static SVG (zero runtime deps); each has a live dashboard counterpart and must stay visually consistent with it.
- **Reference composition** — the stock page chart card:
  ```
  StockChart.svelte
  ├── Card (shadcn)
  │   ├── ChartHeader — Symbol / Price / Change
  │   ├── ChartToolbar — Button / Tabs / DropdownMenu
  │   └── LightweightChart — Candlestick + Volume (lower pane)
  ```

## Motion
- **Entry:** `fadeInUp` — opacity 0→1, y 20→0, duration 0.5s, `whileInView`
- **No:** Infinite loop animations on decorative elements, bounce/elastic easing, hover scale >1.03
- **No:** Animated blur orbs, floating decorative shapes

## Layout Rules
- **No:** Copy-paste identical section layouts. Each section must differ in structure.
- **No:** Nested cards (card inside card).
- **Mock data:** landing mock scenes (showcase portfolio, alert demo, chart overlays) are allowed and centralized in `src/lib/data/landing.ts` (provenance-tagged mock/live/surface/failover) — never scatter hardcoded demo values inside components.
- **Accent-edge cards:** the dashboard NotificationCard uses a 3px left accent border by design (severity coding); avoid it elsewhere.
- **Landing↔dashboard parity:** every landing feature section (Watch/Detect/Explain/Deliver/Review/Control) must have a live dashboard implementation; charts share color roles across both surfaces.

## Landing Page Register
- **Mode:** Brand (not product UI)
- **Hero:** Short headline + 1 line subtitle + 1 CTA. Clean background. Product screenshot as focal point.
- **Features:** Each section uses a different layout. Mock scenes from the content graph, not ad-hoc hardcoded data.
- **Prices:** Clean table, no card wrapper. Live Stripe catalog ($10/$100 Premium, $50/$498 Investor).
- **CTA:** Subtle, not shouty.
- **Footer:** Only real links. No placeholder sections.
