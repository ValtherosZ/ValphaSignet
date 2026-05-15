import { supabase } from "./supabase-client"

const CACHE_TTL_SECONDS = 30

interface CachedQuote {
  symbol: string
  price: number
  change: number
  change_percent: number
  high: number
  low: number
  open: number
  previous_close: number
  updated_at: string
}

export async function getCachedQuotes(symbols: string[]): Promise<Map<string, CachedQuote>> {
  const map = new Map<string, CachedQuote>()
  if (symbols.length === 0) return map

  const cutoff = new Date(Date.now() - CACHE_TTL_SECONDS * 1000).toISOString()
  const { data, error } = await supabase
    .from("cached_quotes")
    .select("*")
    .in("symbol", symbols)
    .gt("updated_at", cutoff)

  if (!error && data) {
    for (const row of data) {
      map.set(row.symbol, row as CachedQuote)
    }
  }
  return map
}

export async function upsertCachedQuotes(
  quotes: Array<{
    symbol: string
    price: number
    change: number
    changePercent: number
    high: number
    low: number
    open: number
    previousClose: number
  }>,
) {
  if (quotes.length === 0) return

  const rows = quotes.map((q) => ({
    symbol: q.symbol,
    price: q.price,
    change: q.change,
    change_percent: q.changePercent,
    high: q.high,
    low: q.low,
    open: q.open,
    previous_close: q.previousClose,
    updated_at: new Date().toISOString(),
  }))

  const { error } = await supabase.from("cached_quotes").upsert(rows, { onConflict: "symbol" })
  if (error) console.error("[cached-quotes] upsert error:", error.message)
}
