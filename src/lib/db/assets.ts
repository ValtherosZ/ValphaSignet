import { supabase, getUserId } from "./supabase-client"
import type { Asset, ClosedTrade, Strategy, WalletSettings } from "./types"

export async function getActiveAssets(): Promise<Asset[]> {
  const { data, error } = await supabase
    .from("assets")
    .select("*")
    .eq("user_id", getUserId())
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
}): Promise<Asset> {
  const { data, error } = await supabase
    .from("assets")
    .insert({
      user_id: getUserId(),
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

export async function updateAsset(id: string, updates: Partial<Pick<Asset, "stop_loss" | "take_profit" | "quantity" | "average_cost" | "strategy_id" | "notes">>) {
  const { data, error } = await supabase.from("assets").update(updates).eq("id", id).select().single()
  if (error) throw error
  return data
}

export async function closeAsset(id: string, exitPrice: number): Promise<ClosedTrade> {
  const { data: asset } = await supabase.from("assets").select("*").eq("id", id).single()
  if (!asset) throw new Error("Asset not found")

  const pnl = (exitPrice - asset.average_cost) * asset.quantity
  const pnlPercent = ((exitPrice - asset.average_cost) / asset.average_cost) * 100

  const { data: trade, error: tradeError } = await supabase
    .from("closed_trades")
    .insert({
      user_id: getUserId(),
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

  await supabase.from("assets").update({ is_active: false }).eq("id", id)
  await updateCashBalance(pnl + exitPrice * asset.quantity)

  return trade
}

export async function getClosedTrades(limit = 50): Promise<ClosedTrade[]> {
  const { data, error } = await supabase
    .from("closed_trades")
    .select("*")
    .eq("user_id", getUserId())
    .order("closed_at", { ascending: false })
    .limit(limit)
  if (error) throw error
  return data
}

export async function getStrategies(): Promise<Strategy[]> {
  const { data, error } = await supabase.from("strategies").select("*").eq("user_id", getUserId())
  if (error) throw error
  return data
}

export async function addStrategy(s: { name: string; description?: string; color?: string }): Promise<Strategy> {
  const { data, error } = await supabase
    .from("strategies")
    .insert({ user_id: getUserId(), name: s.name, description: s.description || null, color: s.color || "bg-blue-500" })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function deleteStrategy(id: string) {
  const { error } = await supabase.from("strategies").delete().eq("id", id)
  if (error) throw error
}

export async function getWalletSettings(): Promise<WalletSettings | null> {
  const { data, error } = await supabase.from("wallet_settings").select("*").eq("user_id", getUserId()).single()
  if (error && error.code === "PGRST116") return null
  if (error) throw error
  return data
}

export async function updateCashBalance(delta: number) {
  let current = await getWalletSettings()
  if (!current) {
    current = await initWallet()
  }
  if (!current) return
  const { error } = await supabase
    .from("wallet_settings")
    .update({ cash_balance: current.cash_balance + delta })
    .eq("id", current.id)
  if (error) throw error
}

export async function initWallet(cash = 50000) {
  const existing = await getWalletSettings()
  if (existing) return existing
  const { data, error } = await supabase
    .from("wallet_settings")
    .insert({ user_id: getUserId(), cash_balance: cash, currency: "USD" })
    .select()
    .single()
  if (error) throw error
  return data
}
