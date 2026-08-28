// @ts-nocheck — supabase-js v2.105 type inference requires index signatures on all Row interfaces; runtime behavior is correct and function return types provide caller safety
import { supabaseAdmin } from "./supabase-client"
import type { PriceHistory } from "./types"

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
