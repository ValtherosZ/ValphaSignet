# ValphaSignet: owner interview sheet

## How this runs

- **One point at a time.** I ask, you answer, I write it into the log at the bottom, then we move to the next point.
- **Biggest points first.** Each answer narrows the questions below it, so later points get quicker.
- **Every point has a default.** If you have no preference, say "default" and we move on.
- **Nothing blocks.** If a point needs thought, say "defer" and I'll park it.
- **Time.** Part 1 is eight points, about 20 to 30 minutes. Parts 2 to 5 can be a second sitting.

Reading, if you want it: `docs/product-direction.md` is the context for every question, and `docs/cohesion-backlog.md` is the work that follows.

## Part 1: Direction (eight points, in this order)

### 1. What is this for?

**Ask:** Is ValphaSignet a side project, a source of income, or a company you want to build? Roughly how many hours a week can it get?

**Why it's here:** It sets how much of the backlog is worth doing.

- Side project: the P0 fixes, the Alert journey and the clean-up. Skip typing the database, dark mode and any native app.
- Income: also do pricing truth, onboarding and the email opt-out early, because they affect sign-ups and deliverability.
- Company: all of it, in order, and a real competitor study before changing prices.

**Default:** income. There is already Stripe and three plans.

### 2. Who is the one user?

**Ask:** Picture the person you built this for. Where do they live, what do they hold, and where do they spend time on their phone?

**Why it's here:** It decides language, market coverage, which channels matter and what the landing says.

- A Thai investor with US stocks and crypto who lives in LINE: the alert-first direction fits, and Thai and LINE-first become likely.
- A global English-speaking trader: English-only stays, and email and push matter as much as LINE.
- Both: the landing still has to lead with one.

**Default:** a Thai investor with US stocks and crypto who lives in LINE.

### 3. What is the one job?

**Ask:** When this works perfectly, what did it do for that person today?

- A. It watched the market and told me when something moved, and why.
- B. It analysed my portfolio.
- C. It kept my trade journal.

**Why it's here:** This is the biggest single answer. It sets the order of the whole backlog and the feature verdicts in Part 3.

- A: the Alert journey goes first, analytics stay as a paid extra, and cash can stay simple.
- B: analytics, currency and numerals go first, and alerts become a feature of the tracker.
- C: trades, fees, partial closes and history go first, and alerts are secondary.

**Default:** A.

### 4. Is the Thai market ever in scope?

**Ask:** Should someone be able to hold SET stocks or Thai funds here, now or later?

**Why it's here:** It needs a different data setup (the free quote feed is US-only), and it decides whether "Thai portfolio tracker" is a claim you make.

- Never: say "US stocks and crypto" on the landing and stop half-building for it.
- Later: keep the currency work, but no SET work this round.
- Now: that is a new project, and it replans the backlog.

**Default:** later, not now.

### 5. One language or two?

**Ask:** Stay English-only, or switch Thai on?

**Why it's here:** About eight items wait on this, from the stock page to the pricing page to the sign-in recovery cards.

- English-only: delete the unused dictionary and the dead switcher, and fix the doc that promises a toggle.
- Thai on: one sweep to move the hardcoded strings into the dictionary, then a check on translation quality.

**Default:** if the user in point 2 is Thai, switch Thai on. Otherwise English-only.

### 6. What is the free tier for?

**Ask:** Should Free be generous so people tell their friends, or tight so people pay sooner?

**Why it's here:** It decides whether free users get LINE and Telegram, and what the pricing and FAQ must say.

- Generous: free gets its one LINE rule and one Telegram rule on every alert type, with daily caps.
- Tight: free is in-app only, LINE and Telegram become the paid perk, and every surface has to say so.

**Default:** generous with caps. It is mostly what the product does today.

### 7. Is AI a headline or an extra?

**Ask:** Should the landing lead with "it explains why", or is that a nice touch on top of alerts?

**Why it's here:** It decides four quotas that are advertised but never enforced, the budget meter, and how much AI work gets fixed first.

- Headline: enforce the quotas, finish the explanation in email and LINE, add the "not advice" line everywhere, and add cost alerts.
- Extra: delete the unused quota fields and the budget meter, keep the one-line reason on alerts, and gate the rest behind Premium.

**Default:** extra. The one-line reason on an alert is the valuable part.

### 8. What will you not build?

**Ask:** Name two or three things people might ask for that you will not do.

**Why it's here:** A "not doing" list is what keeps a product lean, and it settles the remaining feature verdicts without debate.

**Default:** no broker connection, no native app this round, no social features.

## Part 2: What follows from Part 1

| Point | Depends on | Under A (alert-first) | Under B or C |
|---|---|---|---|
| First-class channels | 2, 3 | LINE and Telegram, then email and push | Email and in-app, then LINE |
| Digest send time (backlog D10) | 2 | 08:00 Bangkok, by moving the cron | Keep the US close and fix the copy |
| Calendar timezone (D11) | 2 | Bangkok time, labelled | New York time, labelled |
| Cash model (D4) | 3 | One simple starting balance | The ledger is core |
| Fees and partial closes (D5) | 3 | Not now | Core |
| Free LINE and Telegram on RSI/P/E alerts (D1) | 6 | Allowed with caps | Allowed with caps |
| AI quotas (D6) | 7 | Delete the unused ones | Enforce them |
| Analytics | 3 | Keep as a paid extra | Core |

I'll walk these one at a time once Part 1 is answered. Most will be settled by an earlier answer, so each should take a minute.

## Part 3: Feature verdicts (depends on point 3)

Confirm, change or reject each row. The defaults assume direction A.

| Feature | Default | Changes if |
|---|---|---|
| AI chat | Keep, with a quota | Point 7 is "headline" |
| Analyst and earnings insight | Fix it, gate it, keep it on the stock page | Point 7 is "extra": fold it into the stock page |
| Calculator | Keep, under "Tools" | Point 8 names it |
| Account-balance ledger | Merge into one cash model | Point 3 is C |
| Monitor screen | Fold into news as "movers" | Point 8 names it |
| Chart lab | Remove | |
| Fragment endpoints | Remove | |
| BFF twins of Worker routes | Remove; the Worker is canonical | |
| Second landing | One landing, the app's | Point 1 is "company": keep marketing, fix its host and search settings |
| Promo videos | Remove | You want them back on the landing |
| `mobile/` and native remnants | Archive | Point 8 allows a native app |
| Owner-only push card | Open it to everyone | |

## Part 4: Standing decisions (small, mostly independent)

1. Gain colour: teal or emerald? Default: teal, the brand colour.
2. Email opt-out: a settings link or a one-click token? Default: one-click token.
3. Stripe webhook: which one is registered in the Stripe dashboard, the Worker's or the BFF's? You may need to look. Default: the Worker's, as the docs say.
4. Previews serving ZTX: a bug or intended? Default: bug.
5. Welcome splash on every reload: intended? Default: first visit only.
6. Type the database layer and remove the 13 `@ts-nocheck` files? Default: not this round.
7. Marketing package manager: keep npm and document it, or move to pnpm? Default: document it and add it to CI.
8. Contact identity: one public email for legal, support and contact. Which? Default: the `valphasignet@` address.

## Part 5: Working together

1. Order: the P0 hotfix PR, then the Alert journey, then the next journey by point 3.
2. What you do by hand: database changes through the Supabase SQL editor, the Worker deploy command, and the Stripe and Clerk dashboards.
3. Access: run `gh auth login` on this machine so I can open PRs.
4. Checking in production: I verify in code. You confirm the few items that need the live dashboard or database.
5. Done means: the six journeys in `docs/product-direction.md` run without a dead end.

## Log

Filled in as we go.

| # | Point | Answer | What it changes |
|---|---|---|---|
| 1 | What is this for | Income. More than 20 hours a week. | Work the whole backlog in order. The engineering foundation is worth it. Pricing truth, onboarding and the email opt-out move up. |
| 2 | Who is the one user | A global English-speaking trader. | English-only stays: remove the unused Thai dictionary and the dead switcher, and fix the doc that promises a toggle. Email and push become first-class alongside LINE. Digest stays on the US close (fix the copy). Calendar in New York time, labelled. The landing must say who it is for. |
| 3 | The one job | C. Keep my trade journal. | Trades, fees, partial closes and history go first. Analytics and the cash ledger become core. Alerts become secondary. The alert-first recommendation is dropped. Broker import becomes a key question (see 3a and 3b). |
| 3a | What is a trade | Real trades, logged by hand. | The core model changes: a fill is recorded after the fact and positions are derived from it. Virtual cash becomes optional. Fees and partial closes become core. The money-path fixes (MON-*) are redesigned around fills rather than a paper wallet. The unused `trade_journal` table, its notes and tags, the screenshots column and the `strategies` table are the starting point. |
| 3b | Getting trades in | Manual entry first, then a CSV importer. | CSV import is the first new feature after the journal basics. Broker auto-sync is out for now. |
| 3c | On each journal entry | Notes, partial closes, tags or set-ups. Not fees, not screenshots this round. | Partial closes become core (a change to the trade RPC). Notes and tags build on the unused `trade_journal` and `strategies` tables. Fees move to the not-building list (MON-9 closed as won't-do). Screenshots deferred. |
| 5 | Language | Settled by point 2: English-only for the product. The owner asked for the discussion itself to be held in Thai. | Remove the unused Thai dictionary and the dead switcher. Fix the doc that promises a toggle. |
| 6a | What Free caps | Open positions, analytics depth, alert channels. Not trades per month. | Logging trades is unlimited on Free. Free keeps its daily-capped alert channels; advanced analytics (Sharpe, drawdown, by-tag) becomes paid. `tiers.ts` and every pricing surface are rewritten around these three caps. |
| 4 | Thai market | Later, not now. | Keep the currency work and make the display currency general. No SET or Thai-fund work this round. The landing says US stocks and crypto for now. |
| 5 | Language | | |
| 6 | Free tier | Generous with caps. | Free is a full, useful journal with a cap. Payment is for volume, history and depth. Free gets LINE and Telegram with daily caps, on every alert type (settles backlog D1). Pricing and FAQ copy is rewritten to match. |
| 7 | AI role | A journal coach. | New feature: an AI review of logged trades that finds what the losing (and winning) trades have in common, by time, symbol and tag. It builds on notes and tags (3c). Quotas are rewritten around it. The unused quota fields and the budget meter are replaced. The "not advice" line and prompt hardening apply to it. |
| 8 | Not building | Not this round: SET, broker auto-sync, fees, screenshots, native app. Native: web (PWA) first, Kotlin Multiplatform later (Android then iOS) once the journal is stable; `mobile/` is retired. KMP checked: Stable on Android, iOS and desktop, Beta on web. Open for later: who maintains Kotlin, and Clerk sign-in on mobile. Added for this round: dashboard export as image or PDF. | Six features are closed as deferred, not open. Dashboard export is a new feature this round. |
| 9 | Cash model (from 3a) | A real account: starting balance plus deposits and withdrawals, computed from real trades. | The "insufficient cash" rejection goes (a warning only). The paper-wallet fixes (MON-1 to MON-8) are replaced by a redesign around fills and a real-account ledger. The account-balance ledger becomes core. |
| 10 | Feature verdicts | Keeps all three optional items: the stock AI insight, both landings, and Monitor. Everything else per the defaults table. | Stock AI insight: fix it (AI-1, SEC-1, SEC-5) and show it on the stock page. Both landings stay: fix the Astro site's host and SEO (MKT-3, MKT-4) and add it to CI. Monitor stays as a "movers" view and gets a nav entry. Removed: chart lab, fragments, BFF twins, promo videos, `mobile/`. AI chat merges into the journal coach. Push card opens to all. |
| 11 | Standing decisions | All defaults kept: teal gain colour, one-click email opt-out, ZTX previews are a bug, splash on first visit only, type the database layer this round, marketing stays on npm but is added to CI. Stripe webhook: unsure, he will look in the dashboard. Contact email: valtherosz@gmail.com. | The two Stripe handlers are made to behave identically until he checks. The `valphasignet@` address is replaced by `valtherosz@gmail.com` on every surface (OUT-14). |

## Log (part 2: journal design, same day)

| # | Point | Answer |
|---|---|---|
| J1 | What counts as one closed trade | Each sell (default) |
| J2 | Short selling | Not this round (default) |
| J3 | Cost basis | Average cost (default) |
| J4 | Existing data | Converted to `legacy` fills automatically (default) |
| J5 | Backdated fills | Allowed (default) |
