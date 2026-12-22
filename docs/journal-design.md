# Trade journal core: design

_Status: proposal, written 2026-12-22 for owner review before any code. The direction comes from the owner interview (`docs/owner-interview.md`): real trades logged by hand first, CSV import next, a real account, and notes, partial closes and tags on each entry._

## 1. Goal

Make the journal the centre of the product. A trader logs the fills they really made, and the app works out the rest: open positions, realized P&L, cash, statistics.

## 2. Today versus after

| | Today | After |
|---|---|---|
| Source of truth | The position (`assets`). A "trade" is a position created by spending virtual cash | The fill (`fills`). A position is what the fills add up to |
| Selling | Full close only, through `close_position` | Any quantity up to what is held. Partial closes are ordinary |
| Correcting a mistake | Edit the position's quantity or cost. A closed trade cannot be deleted | Edit or delete the fill. Everything derived is recomputed |
| Cash | Simulated, with "insufficient buying power" rejections | Derived from the starting balance, deposits, withdrawals and fills. Never rejects; warns when negative |
| Note, tag | None. An unused `trade_journal` table exists | Note and strategy (tag) on every fill |
| History | Can export CSV | Can import CSV |
| Dates | A trade happens "now" | A fill has its own date and time. Past fills are allowed |

## 3. Data model

### `fills` (new table, the source of truth)

| Column | Type | Notes |
|---|---|---|
| id | uuid | |
| user_id | text | Clerk id, like every other user table |
| symbol | text | Upper case. Stocks and `*-USD` crypto |
| side | text | `buy` or `sell` |
| quantity | numeric(18,4) | Above zero |
| price | numeric(18,4) | Zero or more |
| traded_at | timestamptz | When the order was really placed |
| note | text | The journal note |
| strategy_id | text | The tag. `strategies` already exists |
| source | text | `manual`, `csv` or `legacy` (see section 6) |
| import_batch_id | uuid | Set for CSV rows |
| created_at, updated_at | timestamptz | |

Indexes: `(user_id, traded_at desc)` and `(user_id, symbol)`. RLS deny-anon, service role only, the same as the rest.

### Derived from fills (kept, so the dashboard and analytics keep working)

**`assets` (open positions).** For each symbol, replay its fills in time order. Buys add quantity at a running weighted average cost. Sells reduce quantity and leave the average cost unchanged. When quantity reaches zero the row is deleted, as today. `asset_type` is set from the symbol, which fixes crypto being stored as `stock`.

**`closed_trades`.** One row per sell fill: `entry_price` is the average cost at that moment, `exit_price` the sell price, `quantity` the sold quantity, `closed_at` the fill time. Two columns are added: `fill_id` (the link) and `opened_at` (the time of the first buy of that position). Statistics keep reading this table unchanged. See decision 1 for the alternative.

**Cash (`wallet_settings.cash_balance`).**

```
cash = deposits − withdrawals + Σ(sell quantity × price) − Σ(buy quantity × price)
```

It is recomputed in full whenever a fill or a ledger entry changes, so it can never drift. `recalculateCash` (which only summed the latest 50 closed trades) is replaced by this.

## 4. Rules

- **Average cost**, not FIFO. It is what the app already uses and what most traders expect.
- **Long only.** A sell that exceeds what is held at that time is rejected with a clear message: add the opening buy first, or check the dates. Short selling is out of this round.
- **Order by time.** Fills are replayed in `traded_at` order, so a backdated fill changes the result correctly.
- **No rejection on cash.** A real trade happened, so it is recorded. If cash goes negative the app shows a warning: check the starting balance or missing deposits.
- **Everything is recomputed per symbol.** One fill changes one symbol's position and closed trades, plus the account's cash.

## 5. Database changes (one migration, `034`)

The owner applies it in the Supabase SQL editor.

1. `CREATE TABLE fills` and the indexes.
2. `ALTER TABLE closed_trades ADD COLUMN fill_id uuid, ADD COLUMN opened_at timestamptz`.
3. RPCs, all `SECURITY DEFINER` and revoked from public, like the existing trade RPCs:
   - `apply_fill(...)`: insert the fill, rebuild that symbol's position and closed trades, rebuild cash. Returns the position, the closed trade (if a sell) and the new cash.
   - `apply_fills_batch(jsonb)`: the same for many rows in one transaction. CSV import uses it.
   - `update_fill(...)` and `delete_fill(...)`: change the fill, then the same rebuild.
   - `rebuild_cash(user_id)`: cash only.
4. The old RPCs (`close_position`, `open_or_merge_position`) stay until the last caller is gone, then are dropped.

Each RPC takes a per-user lock first, so two fills submitted at the same moment cannot interleave.

## 6. Moving existing users

Nobody loses data and nobody's numbers change:

- Every open position becomes a `legacy` buy fill: quantity, average cost, dated when the position was created.
- Every closed trade becomes a `legacy` buy and sell pair with the stored prices and the close date.
- Then positions, closed trades and cash are rebuilt from the fills. The result must equal what the user sees today. The migration logs any difference per user before writing.

## 7. API

| Route | Purpose |
|---|---|
| `GET /api/fills?symbol=` | List fills, newest first |
| `POST /api/fills` | Log a fill |
| `PATCH /api/fills/:id` | Correct a fill |
| `DELETE /api/fills/:id` | Delete a fill |
| `POST /api/fills/import` | CSV import: validate, preview, commit |

`GET /api/assets` stays as it is: the dashboard keeps reading positions, cash and quotes from it. Deposits and withdrawals stay. The paper-only actions (`close`, `update`, `setCash`, `adjustCash`, `recalculateCash`) are removed once no screen calls them.

## 8. Screens

- **"Log a fill"** replaces "New trade". One dialog for both sides: buy or sell, symbol, quantity, price, date and time, note, tag. Selling opens with the held quantity filled in. Any quantity up to that is accepted.
- **Holdings.** "Close" becomes "Log a sell". "Edit quantity or cost" goes away, because those are no longer facts. Editing a fill is the honest way to fix a mistake.
- **Trade history** gains a **Fills** tab: every fill, editable and deletable. This also fixes "users cannot delete a mistaken closed trade".
- **Account.** The ledger page becomes "Deposits and withdrawals" with the starting balance on top. "Set balance" becomes "Set starting balance". A warning appears when cash is negative.

## 9. CSV import

1. Upload a CSV.
2. Map columns: date and time, symbol, side, quantity, price. Common headers are recognised automatically, including the app's own export.
3. Preview the first rows with any rejected lines explained.
4. Commit. Rows that already exist (same symbol, side, quantity, price and time) are skipped, so importing twice is safe.

## 10. Out of this round

Fees, screenshots, short selling, FIFO cost basis, broker auto-sync, and the pricing change (open positions, analytics depth and alert channels). Dashboard export as an image or PDF is its own small step after this.

## 11. Delivery plan

| PR | What | Needs the owner |
|---|---|---|
| 1 | This design | Review |
| 2 | Migration `034` and the RPCs, with a reference implementation of the math in TypeScript and unit tests | Apply the migration in the SQL editor |
| 3 | Server library and the `/api/fills` routes | |
| 4 | "Log a fill" dialog, partial close, Fills tab | |
| 5 | CSV import | |
| 6 | Remove the paper-only actions and update the landing copy | |

## 12. Decisions (answered by the owner on 2026-12-22)

All five were taken with the default.

1. **What counts as one closed trade: each sell.** A position closed in three parts shows three closed trades with exact P&L. The parts stay stored separately, so a "grouped by position" view can be added later from the same data.
2. **Short selling: not this round.** A sell above the held quantity is rejected with a clear message.
3. **Cost basis: average cost.** What the app already uses. Total P&L is the same under any method.
4. **Existing data: converted automatically.** Every position and closed trade becomes `legacy` fills, and the rebuilt numbers are checked against today's before writing.
5. **Backdated fills: allowed.** The form has a date and time field, defaulting to now.
