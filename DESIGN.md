# ValphaSignet Design System

## Brand
- **Product:** Stock trading dashboard for retail investors
- **Voice:** Calm, direct, no hype. Say what it does.
- **Anti-references:** Purple gradients. "Boost your productivity." Generic SaaS. AI-generated decorative elements.
- **In use (landing):** glassmorphism (`.glass-card`), subtle radial-gradient glows behind hero/CTA/security sections, and animated gradient text. Kept restrained — no heavy blur orbs or decorative loops on data UI.

## Colors
Two surfaces, each with its own token set: `dashboard-theme` (app) and `landing-theme` (marketing). Both share a teal + amber palette; all tokens are oklch.

- **Primary:** Teal — `#14b8a6` (`oklch(0.69 0.12 184)`, teal-400). Token: `--primary` (dashboard) / `--ls-accent` (landing).
- **Accent:** Amber (gold) — `#FFAA00` (`oklch(0.80 0.16 75)`). Token: `--accent` (dashboard) / `--ls-accent-2` (landing).
- **Backgrounds:** Warm light only — `#faf9f7` (landing `--ls-bg`), `oklch(0.97 0.004 75)` (dashboard `--background`). No dark theme.
- **Text:** `#1a1a1a` (landing primary), `rgba(0,0,0,0.65)` (secondary), `rgba(0,0,0,0.4)` (muted).
- **Positive:** teal `#14b8a6` (`--ls-up`) | **Negative:** red `#ef4444` (`--ls-down`).

## Typography
- **Fonts:** two pairs, one per surface.
  - Dashboard: **Geist** (`--font-sans`) + **Geist Mono** (`--font-mono`, used for tabular financial figures via `.num`).
  - Landing: **Space Grotesk** (`.font-display`, `--ls-font-display`) for headings + **Outfit** (`--ls-font-body`) for body.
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

## Motion
- **Entry:** `fadeInUp` — opacity 0→1, y 20→0, duration 0.5s, `whileInView`
- **No:** Infinite loop animations on decorative elements, bounce/elastic easing, hover scale >1.03
- **No:** Animated blur orbs, floating decorative shapes

## Layout Rules
- **No:** Copy-paste identical section layouts. Each section must differ in structure.
- **No:** Mockup cards with hardcoded static data as feature showcases.
- **No:** Nested cards (card inside card).
- **No:** Side-tab borders (`border-l-4`).

## Landing Page Register
- **Mode:** Brand (not product UI)
- **Hero:** Short headline + 1 line subtitle + 1 CTA. Clean background. Product screenshot as focal point.
- **Features:** Each section uses a different layout. Text-driven, not mockup-driven.
- **Prices:** Clean table, no card wrapper. Timestamp.
- **CTA:** Subtle, not shouty.
- **Footer:** Only real links. No placeholder sections.
