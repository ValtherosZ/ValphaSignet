# ValphaSignet Design System

## Brand
- **Product:** Stock trading dashboard for retail investors
- **Voice:** Calm, direct, no hype. Say what it does.
- **Anti-references:** Purple gradients. Glassmorphism. "Boost your productivity." Generic SaaS. Blur orbs. AI-generated decorative elements.

## Colors
- **Primary:** Emerald (green) — `emerald-500` (#10b981) to `emerald-700`
- **Accent:** Amber (gold) — `amber-400` to `amber-600`
- **Backgrounds:** White (`white`), off-white (`gray-50`), dark (`gray-900`)
- **Text:** `gray-900` (primary), `gray-500` (secondary), `gray-400` (tertiary)
- **Positive:** `emerald-500` | **Negative:** `red-500`

## Typography
- **Font:** System font stack (via shadcn/ui / Tailwind default)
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
- **Buttons:** `rounded-lg`, emerald primary, outline secondary
- **Cards:** `rounded-xl`, `border border-gray-200`, `shadow-sm` max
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
