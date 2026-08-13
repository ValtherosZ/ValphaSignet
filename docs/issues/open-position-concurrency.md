# Issue: Concurrent "open position" fails under load (cash-balance optimistic-lock bottleneck)

> **Status (2026-07):** The **close** path is **FIXED** via the `close_position`
> Postgres RPC (migration 012). The **open** path is **STILL OPEN** —
> `addOrMergeAsset` + `updateCashBalance` remain two non-atomic writes and the
> CAS retry loop still has 3 retries with no backoff (verified in
> `src/lib/db/assets.ts`). The note about `/api/assets` returning 500 below
> needs re-verification against the live endpoint.

**Type:** bug / scalability
**Severity:** medium–high (silent failures as usage grows)
**Area:** `src/lib/db/assets.ts` (`updateCashBalance`), open-position path

## Summary
Opening a position does two DB writes: `addOrMergeAsset` (insert/merge) then
`updateCashBalance(-cost)`. The cash update uses a compare-and-swap (optimistic
lock) with **only 3 retries and no backoff**. Under concurrent opens **for the
same user**, this contends and throws `updateCashBalance: max retries exceeded`,
so the open fails — but the position row may already be written, leaving cash
and positions inconsistent.

## Where
`src/lib/db/assets.ts` — `updateCashBalance`:
```ts
export async function updateCashBalance(delta, userId, retries = 3) {
  if (retries <= 0) throw new Error("updateCashBalance: max retries exceeded")
  const current = await getWalletSettings(userId)        // read cash C
  const { data } = await supabaseAdmin
    .from("wallet_settings")
    .update({ cash_balance: current.cash_balance + delta })
    .eq("id", current.id)
    .eq("cash_balance", current.cash_balance)            // CAS: only succeeds if cash still == C
    .select()
  if (!data || data.length === 0)
    return updateCashBalance(delta, userId, retries - 1) // immediate retry, no backoff
}
```
`src/routes/api/assets.ts` (open path): `addOrMergeAsset` runs **before** the
cash update, and the two are **not atomic** — no transaction.

## "How many users" — concurrency test (analysis)
- **Different users opening simultaneously:** each writes its own
  `wallet_settings` row → **no CAS contention**. Scales to the Supabase
  connection-pool ceiling (dozens–low-hundreds concurrent) before connection
  errors. ✅ fine for realistic near-term load.
- **Same user opening N positions concurrently** (rapid clicks, multi-tab,
  retries): the CAS serializes — each round only one writer wins, losers retry.
  With max 3 retries, roughly the **4th+ concurrent open for one user fails**
  with `max retries exceeded`. No backoff means retries hammer immediately,
  worsening contention.

> Could not run a live authenticated load test (endpoint needs Clerk auth +
> writes; `/api/assets` is currently returning 500 — see separate issue).
> Figures above are from code analysis of the CAS retry loop.

## Impact
- Silent open failures for a user acting quickly / from multiple tabs.
- **Non-atomic** open: `addOrMergeAsset` can succeed while `updateCashBalance`
  throws → position exists but cash not debited (or vice-versa) → wrong balance.

## Recommended fixes (in order)
1. **Make open atomic** — move add + cash-debit into a Postgres RPC / transaction
   (`supabase.rpc('open_position', ...)`), so a failure rolls back both.
2. **Atomic cash update** — replace read-then-CAS with a single relative update
   (`cash_balance = cash_balance + delta` server-side, or an RPC) so no retry
   loop is needed.
3. If keeping CAS: **add exponential backoff + jitter** and raise the retry
   cap; on final failure, **roll back the asset write**.
4. Add a regression test simulating N concurrent opens for one user.

## Acceptance criteria
- N concurrent opens for the same user all succeed (or fail cleanly with no
  partial state).
- Cash and positions never diverge after a failed/partial open.
