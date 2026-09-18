# Third-Party Processors & Cross-Border Transfers — ValphaSignet

> PDPA s.37(2) processor contracts + s.28.bis cross-border transfer record.
> Last updated: 2026-09-18. Pair with `data-inventory.md`.

## Processor matrix

| Provider | Role | Personal data disclosed | Purpose | Region | DPA status |
|---|---|---|---|---|---|
| **Clerk** (clerk.valphasignet.xyz / api.clerk.com) | Processor (auth) | Email, LINE/Google OAuth identity, session JWTs (`sub`,`azp`,`exp`) | Authentication, email resolution via Backend API | US | ☐ Sign in Clerk dashboard → Security/DPA |
| **Supabase** | Processor (database) | All user tables (see inventory) | System of record | Singapore (ap-southeast-1) | ☐ Standard DPA — activate in dashboard |
| **Cloudflare** | Processor (compute/cache) | Worker hosting, D1/KV/DO storage; transient rate-limit keys `u:${sub}`; observability logs | Gateway, caching, rate limiting | Global edge | ☐ Sign Cloudflare DPA (dashboard → Agreements) |
| **Vercel** | Processor (hosting) | App hosting (sin1); platform logs incl. IP/UA; app-token minting (`sub`) | Hosting, `[client-error]`/`[csp]` logs | Singapore (sin1) | ☐ Standard DPA — enable in dashboard |
| **Vercel AI Gateway** | Processor (AI) | Chat messages + portfolio context (no userId/email/name in prompt) | AI chat feature | US | Same Vercel DPA umbrella |
| **Resend** | Processor (email) | Recipient email + alert content (symbol, prices, AI insight) | Transactional alert/digest delivery | US | ☐ DPA available — sign in dashboard |
| **LINE Corp** | Processor (notifications) | LINE userId + Flex message content (symbol, prices, insight) | Alert push delivery | Japan/Thailand | LINE API terms; ☐ review for DPA needs |
| **Stripe** | Processor (payments) | Email (prefill), userId (client_reference_id + metadata) | Subscriptions. Card data never touches the app | US/global | ☐ Sign Stripe DPA (dashboard → Compliance) |
| **OpenRouter** | Processor (AI) | Symbol, price/change, 5 public headlines — **no user identifiers** | AI alert insights | US/global | Low risk (no personal data) — terms accepted at signup |
| **QuickChart.io** | Sub-processor (charts) | **5 anonymous price points only** — no identifiers | Sparkline image for LINE alerts | US | Low risk — disclose in privacy policy |

## Non-personal-data providers (for completeness)

Finnhub, Yahoo Finance, TradingView, FMP, Forex Factory — receive **tickers/dates only**, never user identifiers. Not PDPA processors in practice.

## Cross-border transfer record (s.28.bis)

Outbound transfers of personal data from Thailand:

| Destination | Data | Mechanism |
|---|---|---|
| US (Clerk, Stripe, Resend, Vercel AI Gateway, OpenRouter) | Identity/billing/email/alert content/chat context | ☐ Contractual safeguards — use provider DPA/contract clauses |
| Singapore (Supabase, Vercel hosting) | Full user dataset | ☐ Same |
| Japan/Thailand (LINE) | LINE userId + message content | LINE API Terms of Use |
| Global edge (Cloudflare) | Transient keys, D1/KV | ☐ Cloudflare DPA |

**Action:** before public launch, sign each ☐ DPA in the provider dashboard and keep receipts (PDF) in `docs/PDPA/agreements/`. Thailand's PDPC cross-border sub-regulation is still evolving; contractual safeguards via provider DPAs are the current practical mechanism.

## Client-side processors

- ClerkJS (via Worker proxy — cookies pass through `clerk-proxy.ts`, never cached in raw form)
- No analytics, ads, or tracking scripts (CSP-enforced allowlist)
