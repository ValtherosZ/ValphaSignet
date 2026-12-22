# ValphaSignet: product direction

_Updated after the owner interview on 2026-12-22. The questions and answers are in `docs/owner-interview.md`. The work that follows is in `docs/cohesion-backlog.md`._

## 1. One sentence

ValphaSignet is a trade journal for traders anywhere: log the trades you really made, by hand or by CSV import, and see what they say about your trading, with alerts and an AI coach on top.

## 2. Who it is for, and what it is for

- **Primary user:** a global, English-speaking trader. The product stays English-only.
- **Goal:** income, with more than 20 hours a week behind it.
- **The job:** keep my trade journal.

This is a change of core. Until now the product has been a paper-trading simulator with alerts. The audit found three product voices on the landing (alerting, portfolio tracking, AI analyst), a pricing story that disagreed with itself, and features that stood outside any story. The journal answers all three: it is one job, it names the user, and every other feature either supports it or is secondary.

## 3. What changes in the product

| Area | Today | Direction |
|---|---|---|
| Trades | Paper positions bought with virtual cash | Real fills, logged by hand. CSV import is the first new feature after the basics |
| Account | Simulated cash, with "insufficient cash" rejections | A real account: starting balance, deposits, withdrawals. Warnings only, never rejections |
| Journal entries | None. An unused table with notes and tags exists | Notes, partial closes, tags or set-ups. The unused `trade_journal` and `strategies` tables are the starting point |
| AI | Alert one-liner, stock insights, a portfolio chat | A journal coach that finds patterns in the logged trades. The stock insight is fixed and stays on the stock page |
| Free tier | Caps on positions, watchlist symbols and alert rules | Caps on open positions, analytics depth and alert channels. Logging trades is unlimited |
| Dashboard | View only | Export as an image or PDF to share |

## 4. Not this round

- Thai stocks (SET) and Thai funds: later.
- Broker auto-sync.
- Fees.
- Screenshots on trades.
- A native app. Web first. Kotlin Multiplatform comes later, Android first and then iOS.
- Social features beyond the dashboard export.

## 5. Feature list (confirmed by the owner)

| Feature | Verdict | Backlog items |
|---|---|---|
| Trade journal, statistics, real account | Keep, core. The centre of the product. | Replaces MON-1 to MON-8 and MON-11 with a redesign |
| Partial closes, notes, tags | Build. | Uses the existing `trade_journal` and `strategies` tables |
| CSV import | Build, after the journal basics. | |
| Dashboard export (image, PDF) | Build. | Extends the existing PDF export |
| Journal coach (AI) | Build. The AI chat merges into it. Quotas are rewritten around it. | TIER-3, AI-3 to AI-7 |
| Stock AI insight | Keep. Fix it and show it on the stock page. | AI-1, SEC-1, SEC-5 |
| Alerts and watchlist | Keep, secondary. One pipeline. | ALR-1 to ALR-8, ALR-19 |
| Delivery: in-app, email, push, LINE, Telegram | Keep. Email, push and in-app lead; LINE and Telegram stay. | OUT-1 to OUT-16 |
| Analytics | Core, with advanced statistics paid. | CUR-1, COPY-1, DES-4 |
| News, economic and earnings calendar, daily digest | Keep, supporting. US market time, labelled. | NEWS-2 to NEWS-10, AI-9 |
| Monitor screen | Keep, as a "movers" view with a navigation entry. | SH-1 |
| Calculator | Keep, under "Tools". | |
| Both landings | Keep. Fix the Astro site's host and search settings, and add it to CI. | MKT-3, MKT-4, HYG-1 |
| Push settings card | Open to everyone. | ONB-8, PWA-2 |
| Chart lab, fragment endpoints, BFF twins of Worker routes | Remove. | SEC-14, MON-3, API-4 to API-7 |
| Promo videos, `mobile/`, native-app remnants | Remove. | MKT-6, DEAD-1, DEAD-4, DEAD-5 |
| Thai dictionary and language switcher | Remove. The product is English-only. | ONB-3 and the language items below |

## 6. What "cohesive" means

The product agrees with itself. Six tests:

1. One sentence says what it is, and the hero, the README, the pricing page, the emails and the app manifest all repeat it.
2. Every feature supports the journal or is named as secondary, and is reachable from the navigation.
3. There is one name per concept, one colour per meaning, one currency display, one price list, and one plan rule per channel.
4. There is one implementation per feature.
5. Every claim on the landing is true in the app.
6. The same alert reads the same in the app, in email, in push, in LINE and in Telegram.

## 7. What "complete" means

Every kept feature works end to end. Six tests:

1. The journeys in section 8 work without a dead end, on a phone and on a desktop.
2. Every screen has a loading state, an empty state, an error state and a success state.
3. Every piece of user data can be created, exported and deleted.
4. The journal paths and the alert paths have tests.
5. When a feature fails, the user is told and the owner is told.
6. Consent is logged, every email can be opted out of, and the privacy policy covers what is actually stored.

## 8. The journeys that test it

| Journey | Steps | Where it breaks today |
|---|---|---|
| **Find** | Landing, understand, sign up | TIER-5, TIER-6, TIER-19, MKT-1 to MKT-4 |
| **Start** | Sign up, set a starting balance, log a first trade, see the journal | ONB-1, ONB-5, MON-4, MON-11, CUR-1 |
| **Log** | Add a fill with a note and a tag, close part of it, import a CSV | Does not exist yet (section 3) |
| **Review** | Statistics, by tag, the coach, export the dashboard | Does not exist yet. CUR-1, COPY-1, DES-4 |
| **Alert** | Pick a symbol, set a rule, receive it, read why, manage the rule | ALR-1 to ALR-8, ALR-20, OUT-2, OUT-16, PRIV-3, SEC-19 |
| **Pay** | Upgrade, pay, the three caps apply, downgrade | TIER-3 to TIER-9, SEC-1 to SEC-3, API-7, OBS-2, TIER-18 |
| **Leave** | Export, delete the account, everything gone, billing stopped | ACC-1 to ACC-4, ACC-11, API-9 |

## 9. Native app, later

Web first, until the journal is stable. Then Kotlin Multiplatform with Compose Multiplatform: Stable on Android, iOS and desktop as of December 2026, and Beta on the web. It is not a replacement for the web app: the landing needs server-rendered HTML for search, and Compose for the web is still Beta with a runtime of about 7.4 MB. Two things to settle before it starts: who will maintain Kotlin, and how sign-in (Clerk) works on mobile. The backend is already an API, so the app can consume it directly.

## 10. Standing decisions on record

- Gain colour: teal.
- Email opt-out: one-click token.
- Previews serving the ZTX app: a bug, to be fixed.
- Welcome splash: first visit only.
- Database layer: typed this round (removes the 13 `@ts-nocheck` files).
- Marketing site: stays on npm, and is added to CI.
- Stripe webhook: unknown which handler is registered. Both are made to behave the same, and the owner will check the dashboard.
- Official contact address: `valtherosz@gmail.com` on every surface.
