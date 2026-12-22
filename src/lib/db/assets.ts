// @ts-nocheck — supabase-js v2.105 type inference requires index signatures on all Row interfaces; runtime behavior is correct and function return types provide caller safety
import { supabaseAdmin, requireUserId } from "./supabase-client"
import type { Asset, ClosedTrade, Strategy, WalletSettings } from "./types"

export async function getActiveAssets(userId?: string): Promise<Asset[]> {
  const { data, error } = await supabaseAdmin
    .from("assets")
    .select("id,symbol,name,quantity,average_cost,asset_type,strategy_id,stop_loss,take_profit,is_active,created_at,updated_at")
    .eq("user_id", requireUserId(userId))
    .eq("is_active", true)
    .order("created_at", { ascending: false })
  if (error) throw error
  return data
}

export async function addAsset(asset: {
  symbol: string
  quantity: number
  average_cost: number
  asset_type?: string
  strategy_id?: string
  stop_loss?: number | null
  take_profit?: number | null
  name?: string
}, userId?: string): Promise<Asset> {
  const { data, error } = await supabaseAdmin
    .from("assets")
    .insert({
      user_id: requireUserId(userId),
      symbol: asset.symbol.toUpperCase(),
      name: asset.name || asset.symbol.toUpperCase(),
      quantity: asset.quantity,
      average_cost: asset.average_cost,
      asset_type: (asset.asset_type || "stock") as any,
      strategy_id: asset.strategy_id || null,
      stop_loss: asset.stop_loss ?? null,
      take_profit: asset.take_profit ?? null,
      is_active: true,
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function addOrMergeAsset(asset: {
  symbol: string
  quantity: number
  average_cost: number
  asset_type?: string
  strategy_id?: string
  stop_loss?: number | null
  take_profit?: number | null
  name?: string
}, userId?: string): Promise<Asset> {
  const symbol = asset.symbol.toUpperCase()
  const uid = requireUserId(userId)

  const { data: existing } = await supabaseAdmin
    .from("assets")
    .select("id,quantity,average_cost,strategy_id,stop_loss,take_profit,symbol")
    .eq("user_id", uid)
    .eq("symbol", symbol)
    .eq("is_active", true)
    .maybeSingle()

  if (existing) {
    const totalQty = existing.quantity + asset.quantity
    const totalCost = existing.average_cost * existing.quantity + asset.average_cost * asset.quantity
    const newAvgCost = totalCost / totalQty

    const { data, error } = await supabaseAdmin
      .from("assets")
      .update({
        quantity: totalQty,
        average_cost: Math.round(newAvgCost * 10000) / 10000,
        strategy_id: asset.strategy_id || existing.strategy_id,
        stop_loss: asset.stop_loss ?? existing.stop_loss,
        take_profit: asset.take_profit ?? existing.take_profit,
      })
      .eq("id", existing.id)
      .eq("user_id", uid)
      .select()
      .single()
    if (error) throw error
    return data
  }

  return addAsset(asset, userId)
}

export async function updateAsset(id: string, updates: Partial<Pick<Asset, "stop_loss" | "take_profit" | "quantity" | "average_cost" | "strategy_id" | "notes">>, userId?: string) {
  const { data, error } = await supabaseAdmin
    .from("assets")
    .update(updates)
    .eq("id", id)
    .eq("user_id", requireUserId(userId))
    .select()
    .single()
  if (error) throw error
  return data
}

/**
 * Update a position AND re-balance cash for the cost-basis delta.
 *
 * When quantity or average_cost changes, the wallet's cash must be adjusted by
 * the difference between the old and new cost basis — otherwise the cash that
 * was debited at buy time drifts out of sync.
 *
 *   cashDelta = oldCostBasis − newCostBasis
 *
 * (Increasing cost basis → cash decreases; decreasing → cash credited back.)
 */
export async function updateAssetWithCashRebalance(
  id: string,
  updates: Partial<Pick<Asset, "stop_loss" | "take_profit" | "quantity" | "average_cost" | "strategy_id" | "notes">>,
  userId?: string,
): Promise<Asset> {
  const uid = requireUserId(userId)

  const { data: current } = await supabaseAdmin
    .from("assets")
    .select("quantity, average_cost")
    .eq("id", id)
    .eq("user_id", uid)
    .single()
  if (!current) throw new Error("Asset not found")

  const oldCostBasis = current.average_cost * current.quantity
  const newQty = updates.quantity ?? current.quantity
  const newCost = updates.average_cost ?? current.average_cost
  const newCostBasis = newCost * newQty

  const updated = await updateAsset(id, updates, uid)

  const cashDelta = oldCostBasis - newCostBasis
  if (Math.abs(cashDelta) > 0.0001) {
    await updateCashBalance(cashDelta, uid)
  }

  return updated
}

export async function closeAsset(id: string, exitPrice: number, userId?: string): Promise<ClosedTrade> {
  const uid = requireUserId(userId)

  // Try the atomic RPC (close_position). Falls back to the multi-step path
  // if the function doesn't exist yet (migration 012 not applied).
  try {
    const { data: rpcData, error: rpcError } = await (supabaseAdmin as any)
      .rpc('close_position', { p_asset_id: id, p_exit_price: exitPrice, p_user_id: uid })
      .single();
    if (!rpcError && rpcData) return rpcData as ClosedTrade;
  } catch {
    // RPC unavailable — fall through to the multi-step fallback.
  }

  // --- Multi-step fallback (non-atomic; replaced by close_position RPC when available) ---
  const { data: asset } = await supabaseAdmin.from("assets").select("id,symbol,average_cost,quantity,strategy_id").eq("id", id).eq("user_id", uid).single()
  if (!asset) throw new Error("Asset not found")

  const pnl = (exitPrice - asset.average_cost) * asset.quantity
  // Same guard as the close_position RPC (migration 012): a zero-cost
  // position has no percentage return — dividing wrote Infinity, which the
  // numeric column rejected.
  const pnlPercent = asset.average_cost > 0
    ? ((exitPrice - asset.average_cost) / asset.average_cost) * 100
    : 0

  const { data: trade, error: tradeError } = await supabaseAdmin
    .from("closed_trades")
    .insert({
      user_id: uid,
      asset_id: asset.id,
      symbol: asset.symbol,
      strategy_id: asset.strategy_id,
      entry_price: asset.average_cost,
      exit_price: exitPrice,
      quantity: asset.quantity,
      pnl,
      pnl_percent: pnlPercent,
    })
    .select()
    .single()
  if (tradeError) throw tradeError

  // Delete the row rather than flipping is_active=false. The closed trade is
  // already recorded in closed_trades (above), and no code ever reads inactive
  // asset rows. Keeping them around collided with the UNIQUE(user_id, symbol,
  // is_active) constraint: re-opening then re-closing a symbol you'd closed
  // before produced a second (user, symbol, false) row → 23505 → close failed.
  const { error: delError } = await supabaseAdmin.from("assets").delete().eq("id", id).eq("user_id", uid)
  if (delError) throw delError
  await updateCashBalance(exitPrice * asset.quantity, userId)

  return trade
}

export async function deleteClosedTrade(id: string, userId?: string): Promise<void> {
  const { error } = await supabaseAdmin.from("closed_trades").delete().eq("id", id).eq("user_id", requireUserId(userId))
  if (error) throw error
}

/**
 * Wipe a user's analytics state: closed trades, balance entries, and open
 * positions. The wallet cash balance (wallet_settings) is INTENTIONALLY kept
 * so the user doesn't lose their funded balance — only their trade history and
 * holdings. Returns counts per table for the response.
 *
 * Not transactional (Supabase REST has no multi-table tx); the deletes run in
 * sequence. A failure mid-way surfaces as a thrown error so the API handler
 * returns 500 instead of falsely reporting success.
 */
export async function resetAnalyticsData(userId?: string): Promise<{
  trades: number
  entries: number
  positions: number
}> {
  const uid = requireUserId(userId)

  const [tradesRes, entriesRes, positionsRes] = await Promise.all([
    supabaseAdmin.from("closed_trades").delete().eq("user_id", uid).select("id"),
    supabaseAdmin.from("balance_entries").delete().eq("user_id", uid).select("id"),
    supabaseAdmin.from("assets").delete().eq("user_id", uid).select("id"),
  ])

  if (tradesRes.error) throw tradesRes.error
  if (entriesRes.error) throw entriesRes.error
  if (positionsRes.error) throw positionsRes.error

  return {
    trades: tradesRes.data?.length ?? 0,
    entries: entriesRes.data?.length ?? 0,
    positions: positionsRes.data?.length ?? 0,
  }
}

export async function getClosedTrades(limit = 50, userId?: string): Promise<ClosedTrade[]> {
  const { data, error } = await supabaseAdmin
    .from("closed_trades")
    .select("id,symbol,entry_price,exit_price,quantity,pnl,pnl_percent,closed_at,strategy_id,asset_id")
    .eq("user_id", requireUserId(userId))
    .order("closed_at", { ascending: false })
    .limit(limit)
  if (error) throw error
  return data
}

/**
 * Sum of realized P&L over ALL closed trades. `getClosedTrades` caps rows and
 * PostgREST caps unbounded reads, so a reduce over its result silently
 * truncates for active accounts. Pages the table and sums the returned values.
 */
export async function sumClosedPnl(userId?: string): Promise<number> {
  const uid = requireUserId(userId)
  const CHUNK = 1000
  let total = 0
  // Keyset paging on the primary key: each page continues strictly after the
  // previous page's last row, so no row is read twice or skipped while trades
  // are being closed. (Offset paging shifted underneath it: a trade closed
  // mid-read moved every later row down one slot.)
  let afterId: string | null = null
  for (;;) {
    let query = supabaseAdmin
      .from("closed_trades")
      .select("pnl,id")
      .eq("user_id", uid)
      .order("id", { ascending: true })
      .limit(CHUNK)
    if (afterId) query = query.gt("id", afterId)
    const { data, error } = await query
    if (error) throw error
    const rows = (data ?? []) as { pnl: number | string | null; id: string }[]
    for (const r of rows) total += Number(r.pnl ?? 0)
    if (rows.length < CHUNK) break
    afterId = rows[rows.length - 1].id
  }
  return total
}

export async function getStrategies(userId?: string): Promise<Strategy[]> {
  const { data, error } = await supabaseAdmin.from("strategies").select("id,name,description,color").eq("user_id", requireUserId(userId))
  if (error) throw error
  return data
}

export async function addStrategy(s: { name: string; description?: string; color?: string }, userId?: string): Promise<Strategy> {
  const { data, error } = await supabaseAdmin
    .from("strategies")
    .insert({ user_id: requireUserId(userId), name: s.name, description: s.description || null, color: s.color || "bg-blue-500" })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function deleteStrategy(id: string, userId?: string) {
  const { error } = await supabaseAdmin.from("strategies").delete().eq("id", id).eq("user_id", requireUserId(userId))
  if (error) throw error
}

export async function updateStrategy(id: string, updates: { name?: string; description?: string; color?: string }, userId?: string) {
  const { data, error } = await supabaseAdmin
    .from("strategies")
    .update(updates)
    .eq("id", id)
    .eq("user_id", requireUserId(userId))
    .select()
    .single()
  if (error) throw error
  return data
}

export async function getWalletSettings(userId?: string): Promise<WalletSettings | null> {
  const { data, error } = await supabaseAdmin.from("wallet_settings").select("id,user_id,cash_balance,currency").eq("user_id", requireUserId(userId)).single()
  if (error && error.code === "PGRST116") return null
  if (error) throw error
  return data
}

export async function updateCashBalance(delta: number, userId?: string, retries = 3): Promise<void> {
  if (retries <= 0) throw new Error("updateCashBalance: max retries exceeded")
  let current = await getWalletSettings(userId)
  if (!current) {
    current = await initWallet(0, userId)
  }
  if (!current) return
  const { data, error } = await supabaseAdmin
    .from("wallet_settings")
    .update({ cash_balance: current.cash_balance + delta })
    .eq("id", current.id)
    .eq("cash_balance", current.cash_balance)
    .select()
  if (error) throw error
  if (!data || data.length === 0) {
    return updateCashBalance(delta, userId, retries - 1)
  }
}

export async function initWallet(cash = 0, userId?: string) {
  const existing = await getWalletSettings(userId)
  if (existing) return existing
  const { data, error } = await supabaseAdmin
    .from("wallet_settings")
    .insert({ user_id: requireUserId(userId), cash_balance: cash, currency: "USD" })
    .select()
    .single()
  if (error) throw error
  return data
}
