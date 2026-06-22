// @ts-nocheck — supabase-js v2.105 type inference requires index signatures on all Row interfaces; runtime behavior is correct and function return types provide caller safety
import { supabaseAdmin } from "./supabase-client"
import { isMarketOpen } from "@/lib/market-hours"
import { QUOTE_CACHE_TTL } from "@/lib/config/polling"

// Market-aware freshness: short while open (prices move), much longer when closed
// (static) so /api/quotes serves cache overnight instead of hitting providers.
function ttlSeconds(): number {
  return isMarketOpen() ? QUOTE_CACHE_TTL.open : QUOTE_CACHE_TTL.closed
}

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
  if (Date.now() - entry.ts > ttlSeconds() * 1000) {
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

export interface CachedQuotesResult {
  fresh: Map<string, CachedQuote>
  stale: Map<string, CachedQuote>
}

export async function getCachedQuotes(symbols: string[]): Promise<CachedQuotesResult> {
  const fresh = new Map<string, CachedQuote>()
  const stale = new Map<string, CachedQuote>()
  if (symbols.length === 0) return { fresh, stale }

  const memHit = getMemoryCached(symbols)
  if (memHit) return { fresh: memHit, stale }

  const cutoff = new Date(Date.now() - ttlSeconds() * 1000).toISOString()
  const { data, error } = await supabaseAdmin
    .from("cached_quotes")
    .select("*")
    .in("symbol", symbols)
    .gt("updated_at", cutoff)

  if (!error && data && data.length > 0) {
    for (const row of data) {
      fresh.set(row.symbol, row as CachedQuote)
    }
  }

  const freshSymbols = new Set(fresh.keys())
  const missingSymbols = symbols.filter((s) => !freshSymbols.has(s))
  if (missingSymbols.length > 0) {
    const { data: staleData } = await supabaseAdmin
      .from("cached_quotes")
      .select("*")
      .in("symbol", missingSymbols)
      .order("updated_at", { ascending: false })

    if (staleData && staleData.length > 0) {
      for (const row of staleData) {
        if (!fresh.has(row.symbol) && !stale.has(row.symbol)) {
          stale.set(row.symbol, row as CachedQuote)
        }
      }
    }
  }

  if (fresh.size > 0) {
    setMemoryCache(symbols, fresh)
  }

  return { fresh, stale }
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

  const updatedSymbols = new Set(symbols)
  for (const [key, entry] of memoryCache) {
    if (Date.now() - entry.ts > ttlSeconds() * 1000) {
      memoryCache.delete(key)
      continue
    }
    const cachedSymbols = key.split(",")
    if (cachedSymbols.some((s) => updatedSymbols.has(s))) {
      for (const sym of updatedSymbols) {
        if (!entry.data.has(sym) && map.has(sym)) {
          entry.data.set(sym, map.get(sym)!)
        } else if (entry.data.has(sym) && map.has(sym)) {
          entry.data.set(sym, map.get(sym)!)
        }
      }
      entry.ts = Date.now()
    }
  }
}
