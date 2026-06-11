import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { getAuthUserId } from "@/lib/auth"

const addPositionSchema = z.object({
  symbol: z.string().min(1).max(10),
  quantity: z.number().positive(),
  average_cost: z.number().positive(),
  asset_type: z.string().optional(),
  strategy_id: z.string().nullable().optional(),
  stop_loss: z.number().nullable().optional(),
  take_profit: z.number().nullable().optional(),
  name: z.string().optional(),
})

const closePositionSchema = z.object({
  id: z.string().uuid(),
  exitPrice: z.number().positive(),
})

const updatePositionSchema = z.object({
  id: z.string().uuid(),
  updates: z.object({
    stop_loss: z.number().nullable().optional(),
    take_profit: z.number().nullable().optional(),
    quantity: z.number().positive().optional(),
    average_cost: z.number().positive().optional(),
    strategy_id: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
  }),
})

const adjustCashSchema = z.object({
  delta: z.number(),
})

const setCashSchema = z.object({
  amount: z.number().nonnegative(),
})

const addStrategySchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().optional(),
  color: z.string().optional(),
})

const updateStrategySchema = z.object({
  id: z.string().uuid(),
  updates: z.object({
    name: z.string().optional(),
    description: z.string().optional(),
    color: z.string().optional(),
  }),
})

const deleteStrategySchema = z.object({
  id: z.string().uuid(),
  // Exit prices for the strategy's open positions, keyed by asset id. The client
  // supplies its live prices so positions close at the same value shown in the UI;
  // any missing price falls back to the position's average cost (zero P&L).
  prices: z.record(z.string(), z.number().positive()).optional(),
})

const createAlertRuleSchema = z.object({
  symbol: z.string().min(1).max(10),
  metric: z.enum(["price", "rsi", "pe_ratio", "market_cap", "dividend_yield", "change_percent", "volume", "macd_signal"]),
  operator: z.enum(["gt", "lt", "gte", "lte", "eq", "crosses_above", "crosses_below"]),
  threshold: z.number(),
  channels: z.array(z.enum(["discord", "line", "in_app", "email"])).optional(),
  cooldown_minutes: z.number().min(1).optional(),
})

const markNotificationReadSchema = z.object({
  id: z.string().uuid(),
})

const logBalanceSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  balance: z.number().nonnegative(),
  type: z.enum(["deposit", "withdrawal", "trade_pnl", "manual", "adjustment"]),
  amount: z.number().nullable().optional(),
  note: z.string().nullable().optional(),
})

export const addPosition = createServerFn({ method: "POST" }).handler(
  // @ts-expect-error
  async ({ request, data }: { request: Request; data: unknown }) => {
    const userId = await getAuthUserId(request)
    const body = addPositionSchema.parse(data)
    const { addOrMergeAsset, updateCashBalance } = await import("@/lib/db/assets")
    const cost = body.average_cost * body.quantity
    await addOrMergeAsset(body, userId)
    await updateCashBalance(-cost, userId)
    return { ok: true }
  },
)

export const closePosition = createServerFn({ method: "POST" }).handler(
  // @ts-expect-error
  async ({ request, data }: { request: Request; data: unknown }) => {
    try {
      const userId = await getAuthUserId(request)
      const body = closePositionSchema.parse(data)
      const { closeAsset } = await import("@/lib/db/assets")
      return await closeAsset(body.id, body.exitPrice, userId)
    } catch (e: any) {
      // Log the real cause to Vercel runtime logs — closes were failing with an
      // opaque 500 and the actual reason was invisible. Re-throw a clear message.
      const detail = e?.message || e?.code || JSON.stringify(e)
      console.error("[closePosition] failed:", detail, "| payload:", JSON.stringify(data))
      throw new Error(`closePosition failed: ${detail}`)
    }
  },
)

export const updatePosition = createServerFn({ method: "POST" }).handler(
  // @ts-expect-error
  async ({ request, data }: { request: Request; data: unknown }) => {
    const userId = await getAuthUserId(request)
    const body = updatePositionSchema.parse(data)
    const { updateAsset } = await import("@/lib/db/assets")
    return updateAsset(body.id, body.updates, userId)
  },
)

export const adjustCash = createServerFn({ method: "POST" }).handler(
  // @ts-expect-error
  async ({ request, data }: { request: Request; data: unknown }) => {
    const userId = await getAuthUserId(request)
    const body = adjustCashSchema.parse(data)
    const { updateCashBalance } = await import("@/lib/db/assets")
    await updateCashBalance(body.delta, userId)
    return { success: true }
  },
)

export const setCash = createServerFn({ method: "POST" }).handler(
  // @ts-expect-error
  async ({ request, data }: { request: Request; data: unknown }) => {
    const userId = await getAuthUserId(request)
    const body = setCashSchema.parse(data)
    const { getWalletSettings, initWallet } = await import("@/lib/db/assets")
    let wallet = await getWalletSettings(userId)
    if (!wallet) wallet = await initWallet(0, userId)
    if (!wallet) throw new Error("No wallet")
    const { supabaseAdmin } = await import("@/lib/db/supabase-client")
    const { error } = await supabaseAdmin.from("wallet_settings").update({ cash_balance: body.amount }).eq("id", wallet.id)
    if (error) throw error
    return { success: true, cash: body.amount }
  },
)

export const addStrategyFn = createServerFn({ method: "POST" }).handler(
  // @ts-expect-error
  async ({ request, data }: { request: Request; data: unknown }) => {
    const userId = await getAuthUserId(request)
    const body = addStrategySchema.parse(data)
    const { addStrategy } = await import("@/lib/db/assets")
    return addStrategy(body, userId)
  },
)

export const updateStrategyFn = createServerFn({ method: "POST" }).handler(
  // @ts-expect-error
  async ({ request, data }: { request: Request; data: unknown }) => {
    const userId = await getAuthUserId(request)
    const body = updateStrategySchema.parse(data)
    const { updateStrategy } = await import("@/lib/db/assets")
    return updateStrategy(body.id, body.updates, userId)
  },
)

export const deleteStrategyFn = createServerFn({ method: "POST" }).handler(
  // @ts-expect-error
  async ({ request, data }: { request: Request; data: unknown }) => {
    const userId = await getAuthUserId(request)
    const body = deleteStrategySchema.parse(data)
    const { deleteStrategy, getActiveAssets, closeAsset } = await import("@/lib/db/assets")
    // Close every open position linked to this strategy before removing it. The
    // open set is read from the DB (authoritative) rather than trusting the client.
    const linked = (await getActiveAssets(userId)).filter((a) => a.strategy_id === body.id)
    let closed = 0
    for (const asset of linked) {
      const exitPrice = body.prices?.[asset.id] ?? asset.average_cost
      await closeAsset(asset.id, exitPrice, userId)
      closed++
    }
    await deleteStrategy(body.id, userId)
    return { success: true, closed }
  },
)

export const createAlertRuleFn = createServerFn({ method: "POST" }).handler(
  // @ts-expect-error
  async ({ request, data }: { request: Request; data: unknown }) => {
    const userId = await getAuthUserId(request)
    const body = createAlertRuleSchema.parse(data)
    const { createAlertRule } = await import("@/lib/db/alert-rules")
    return createAlertRule(body, userId)
  },
)

export const markNotificationReadFn = createServerFn({ method: "POST" }).handler(
  // @ts-expect-error
  async ({ request, data }: { request: Request; data: unknown }) => {
    const userId = await getAuthUserId(request)
    const body = markNotificationReadSchema.parse(data)
    const { markNotificationRead } = await import("@/lib/db/alert-rules")
    await markNotificationRead(body.id, userId)
    return { ok: true }
  },
)

export const logBalance = createServerFn({ method: "POST" }).handler(
  // @ts-expect-error
  async ({ request, data }: { request: Request; data: unknown }) => {
    const userId = await getAuthUserId(request)
    const body = logBalanceSchema.parse(data)
    const { addBalanceEntry } = await import("@/lib/db/account-balances")
    return addBalanceEntry(body, userId)
  },
)
