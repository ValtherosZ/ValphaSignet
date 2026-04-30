import { priceCache, fundamentalsCache, PRICE_TTL, FUNDAMENTALS_TTL } from "../cache.js"

const FINNHUB_KEY = process.env.FINNHUB_API_KEY || "demo"

export async function fetchFinnhubPrice(symbol: string): Promise<number | null> {
  const cached = priceCache.get(`price:${symbol}`)
  if (cached !== undefined) return cached

  try {
    const res = await fetch(
      `https://finnhub.io/api/v1/quote?symbol=${symbol}&token=${FINNHUB_KEY}`
    )
    if (!res.ok) return null
    const data = await res.json()
    if (!data.c) return null

    priceCache.set(`price:${symbol}`, data.c, PRICE_TTL)
    return data.c
  } catch {
    return null
  }
}

export async function fetchFinnhubPrices(symbols: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>()
  const uncached: string[] = []

  for (const s of symbols) {
    const cached = priceCache.get(`price:${s}`)
    if (cached !== undefined) {
      map.set(s, cached)
    } else {
      uncached.push(s)
    }
  }

  if (uncached.length === 0) return map

  const results = await Promise.allSettled(
    uncached.map(async (s) => {
      const price = await fetchFinnhubPrice(s)
      return { symbol: s, price }
    })
  )

  for (const r of results) {
    if (r.status === "fulfilled" && r.value.price !== null) {
      map.set(r.value.symbol, r.value.price)
    }
  }

  return map
}

export async function fetchFinnhubCompany(symbol: string): Promise<Record<string, any> | null> {
  const cached = fundamentalsCache.get(`company:${symbol}`)
  if (cached) return cached

  try {
    const res = await fetch(
      `https://finnhub.io/api/v1/stock/profile2?symbol=${symbol}&token=${FINNHUB_KEY}`
    )
    if (!res.ok) return null
    const data = await res.json()
    if (!data || !data.name) return null

    fundamentalsCache.set(`company:${symbol}`, data, FUNDAMENTALS_TTL)
    return data
  } catch {
    return null
  }
}

export async function fetchFinnhubFinancials(symbol: string): Promise<Record<string, any> | null> {
  const cached = fundamentalsCache.get(`financials:${symbol}`)
  if (cached) return cached

  try {
    const res = await fetch(
      `https://finnhub.io/api/v1/stock/metric?symbol=${symbol}&metric=all&token=${FINNHUB_KEY}`
    )
    if (!res.ok) return null
    const data = await res.json()
    if (!data || !data.metric) return null

    fundamentalsCache.set(`financials:${symbol}`, data.metric, FUNDAMENTALS_TTL)
    return data.metric
  } catch {
    return null
  }
}
