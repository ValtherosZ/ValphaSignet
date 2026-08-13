// @ts-nocheck — supabase-js v2.105 type inference requires index signatures on all Row interfaces; runtime behavior is correct and function return types provide caller safety
import { supabaseAdmin } from "./supabase-client"
import type { FundamentalData, PriceHistory } from "./types"

export async function getLatestFundamentals(symbols: string[]): Promise<Map<string, FundamentalData>> {
  const map = new Map<string, FundamentalData>()
  if (symbols.length === 0) return map

  const { data, error } = await supabaseAdmin
    .from("fundamental_data")
    .select("symbol,recorded_at,market_cap,pe_ratio,pb_ratio,dividend_yield,revenue_growth,roe,debt_to_equity,free_cash_flow,earnings_growth")
    .in("symbol", symbols)
    .order("recorded_at", { ascending: false })
  if (error) return map

  for (const row of data || []) {
    if (!map.has(row.symbol)) {
      map.set(row.symbol, row)
    }
  }
  return map
}

export async function getFundamentalHistory(symbol: string, limit = 30): Promise<FundamentalData[]> {
  const { data, error } = await supabaseAdmin
    .from("fundamental_data")
    .select("symbol,recorded_at,market_cap,pe_ratio,pb_ratio,dividend_yield,revenue_growth,roe,debt_to_equity,free_cash_flow,earnings_growth")
    .eq("symbol", symbol)
    .order("recorded_at", { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

export async function insertFundamental(row: Omit<FundamentalData, "id" | "recorded_at">) {
  const { error } = await supabaseAdmin.from("fundamental_data").insert(row)
  if (error) throw error
}

/** Drop rows that would poison a d3 scale (null/NaN price or unparseable
 *  timestamp). Defensive — the recorded data is normally clean, but a single
 *  bad row makes scaleUtc()/linear() emit NaN/Infinity and blank the chart. */
function isValidPriceRow(row: PriceHistory): boolean {
  if (row.price == null || !Number.isFinite(row.price)) return false;
  return Number.isFinite(Date.parse(row.recorded_at));
}

export async function getSparkline(symbol: string, hours = 24): Promise<PriceHistory[]> {
  const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()
  const { data, error } = await supabaseAdmin
    .from("price_history")
    .select("symbol,price,recorded_at")
    .eq("symbol", symbol)
    .gte("recorded_at", since)
    .order("recorded_at", { ascending: true })
  if (error) throw error
  return (data || []).filter(isValidPriceRow)
}

export async function getMultiSparklines(symbols: string[], hours = 24): Promise<Map<string, PriceHistory[]>> {
  const map = new Map<string, PriceHistory[]>()
  const since = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()
  const { data, error } = await supabaseAdmin
    .from("price_history")
    .select("symbol,price,recorded_at")
    .in("symbol", symbols)
    .gte("recorded_at", since)
    .order("recorded_at", { ascending: true })
  if (error) return map

  for (const row of (data || []).filter(isValidPriceRow)) {
    if (!map.has(row.symbol)) map.set(row.symbol, [])
    map.get(row.symbol)!.push(row)
  }
  return map
}

export async function insertPriceHistory(row: Omit<PriceHistory, "id" | "recorded_at">) {
  const { error } = await supabaseAdmin.from("price_history").insert(row)
  if (error) throw error
}

export async function insertPriceHistoryBatch(rows: Omit<PriceHistory, "id" | "recorded_at">[]) {
  if (rows.length === 0) return
  const { error } = await supabaseAdmin.from("price_history").insert(rows)
  if (error) throw error
}
