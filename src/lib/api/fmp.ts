const FMP_BASE = "https://financialmodelingprep.com"

function getKey(): string {
  return (typeof process !== "undefined" && process.env?.FMP_API_KEY) || "demo"
}

// FMP's free tier is only 250 requests/day, so we cache aggressively. FMP data
// (profiles, ratings, DCF, filings) changes slowly, so serving a few-hours-old
// copy is fine and keeps us well under quota. The cache is in-memory, so it's
// per-instance and resets on serverless cold starts — best-effort, not a hard
// guarantee, but it collapses the repeated browsing calls that burn the quota.
const TTL = {
  short: 10 * 60_000, // news — refreshes through the day
  hour: 60 * 60_000, // insider trades, earnings calendar
  long: 6 * 60 * 60_000, // ratings, DCF valuations
  day: 24 * 60 * 60_000, // company profile — effectively static
} as const

const MAX_ENTRIES = 200 // bound memory; evicts oldest when exceeded

interface CacheEntry {
  expires: number
  data: any
}
const cache = new Map<string, CacheEntry>()
// Coalesce concurrent identical requests so a cold-cache burst makes one call.
const inFlight = new Map<string, Promise<any>>()

function cacheKey(path: string, params: Record<string, string>): string {
  const sorted = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&")
  return `${path}?${sorted}`
}

async function fmpFetchRaw(path: string, params: Record<string, string>): Promise<any> {
  const url = new URL(`${FMP_BASE}${path}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const res = await fetch(url.toString(), {
    headers: {
      "User-Agent": "ValphaSignet/1.0",
      "apikey": getKey(),
    },
  })
  if (!res.ok) {
    const body = await res.text().catch(() => "")
    throw new Error(`FMP ${res.status}: ${body.slice(0, 200)}`)
  }
  return res.json()
}

async function fmpFetch(path: string, params: Record<string, string> = {}, ttl: number = TTL.hour): Promise<any> {
  const key = cacheKey(path, params)
  const now = Date.now()

  const hit = cache.get(key)
  if (hit && hit.expires > now) return hit.data

  // A request for this key is already in flight — wait on it instead of duplicating.
  const pending = inFlight.get(key)
  if (pending) return pending

  const promise = (async () => {
    try {
      const data = await fmpFetchRaw(path, params)
      if (cache.size >= MAX_ENTRIES) {
        const oldest = cache.keys().next().value
        if (oldest !== undefined) cache.delete(oldest)
      }
      cache.set(key, { expires: now + ttl, data }) // only successful responses are cached
      return data
    } finally {
      inFlight.delete(key)
    }
  })()

  inFlight.set(key, promise)
  return promise
}

export async function getEarningsCalendar(from: string, to: string): Promise<any[]> {
  const data = await fmpFetch("/stable/earning-calendar", { from, to }, TTL.hour)
  return Array.isArray(data) ? data : []
}

export async function getInsiderTrading(symbol: string, limit = "20"): Promise<any[]> {
  const data = await fmpFetch("/stable/insider-trading", { symbol, limit }, TTL.hour)
  return Array.isArray(data) ? data : []
}

export async function getDCF(symbol: string): Promise<any> {
  const data = await fmpFetch("/stable/discounted-cash-flow", { symbol }, TTL.long)
  return Array.isArray(data) ? data[0] : data
}

export async function getFMPNews(symbol?: string, limit = "10"): Promise<any[]> {
  const params: Record<string, string> = { limit }
  if (symbol) params.symbol = symbol
  const data = await fmpFetch("/stable/stock-news", params, TTL.short)
  return Array.isArray(data) ? data : []
}

export async function getCompanyProfile(symbol: string): Promise<any> {
  const data = await fmpFetch("/stable/profile", { symbol }, TTL.day)
  return Array.isArray(data) ? data[0] : data
}

export async function getCompanyRating(symbol: string): Promise<any> {
  const data = await fmpFetch("/stable/rating", { symbol }, TTL.long)
  return Array.isArray(data) ? data[0] : data
}
