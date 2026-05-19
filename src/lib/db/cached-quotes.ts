import { supabaseAdmin } from "./supabase-client"

const CACHE_TTL_SECONDS = 60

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

type QuoteInput = {
  symbol: string
  price: number
  change: number
  changePercent: number
  high: number
  low: number
  open: number
  previousClose: number
}

const memoryCache = new Map<string, { data: Map<string, CachedQuote>; ts: number }>()

function getMemoryKey(symbols: string[]): string {
  return [...symbols].sort().join(",")
}

function getMemoryCached(symbols: string[]): Map<string, CachedQuote> | null {
  const key = getMemoryKey(symbols)
  const entry = memoryCache.get(key)
  if (!entry) return null
  if (Date.now() - entry.ts > CACHE_TTL * 1000) {
    memoryCache.delete(key)
    return null
  }
  return entry.data
}

function setMemoryCache(symbols: string[], data: Map<string, CachedQuote>) {
  const key = getMemoryKey(symbols)
  memoryCache.set(key, { data, ts: Date.now() })
  if (memoryCache.size > 50) {
    const oldest = [...memoryCache.entries()].sort((a, b) => a[1].ts - b[1].ts)[0]
    if (oldest) memoryCache.delete(oldest[0])
  }
}

export async function getCachedQuotes(symbols: string[]): Promise<Map<string, CachedQuote>> {
  const map = new Map<string, CachedQuote>()
  if (symbols.length === 0) return map

  const memHit = getMemoryCached(symbols)
  if (memHit) return memHit

  const cutoff = new Date(Date.now() - CACHE_TTL_SECONDS * 1000).toISOString()
  const { data, error } = await supabaseAdmin
    .from("cached_quotes")
    .select("*")
    .in("symbol", symbols)
    .gt("updated_at", cutoff)

  if (!error && data && data.length > 0) {
    for (const row of data) {
      map.set(row.symbol, row as CachedQuote)
    }
    setMemoryCache(symbols, map)
    return map
  }

  const { data: staleData } = await supabaseAdmin
    .from("cached_quotes")
    .select("*")
    .in("symbol", symbols)
    .order("updated_at", { ascending: false })

  if (staleData && staleData.length > 0) {
    for (const row of staleData) {
      if (!map.has(row.symbol)) {
        map.set(row.symbol, row as CachedQuote)
      }
    }
  }

  return map
}

export async function upsertCachedQuotes(quotes: QuoteInput[]) {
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

  const { error } = await supabaseAdmin.from("cached_quotes").upsert(rows, { onConflict: "symbol" })
  if (error) console.error("[cached-quotes] upsert error:", error.message)

  const symbols = quotes.map((q) => q.symbol)
  const map = new Map<string, CachedQuote>()
  for (const q of quotes) {
    map.set(q.symbol, {
      symbol: q.symbol,
      price: q.price,
      change: q.change,
      change_percent: q.changePercent,
      high: q.high,
      low: q.low,
      open: q.open,
      previous_close: q.previousClose,
      updated_at: new Date().toISOString(),
    })
  }
  setMemoryCache(symbols, map)
}
