import { createFileRoute } from "@tanstack/react-router"

const FINNHUB_TIMEOUT = 3000
const YAHOO_TIMEOUT = 5000
const MAX_STALE_MS = 5 * 60 * 1000
const STALE_GRACE_MS = 20 * 60 * 1000
const FINNHUB_RATE_LIMIT = 55
const IS_DEV = typeof process !== "undefined" && process.env.NODE_ENV === "development"

const finnhubCalls: number[] = []

function canCallFinnhub(): boolean {
  const now = Date.now()
  while (finnhubCalls.length > 0 && now - finnhubCalls[0] > 60_000) finnhubCalls.shift()
  return finnhubCalls.length < FINNHUB_RATE_LIMIT
}

function recordFinnhubCall() {
  finnhubCalls.push(Date.now())
}

function normalizeSymbol(s: string): string {
  return s.replace(/\.[A-Z]+$/, "").toUpperCase()
}

function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  return fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
}

interface QuoteResult {
  symbol: string
  price: number
  change: number
  changePercent: number
  high: number
  low: number
  open: number
  previousClose: number
}

function quoteFromFinnhub(symbol: string, d: any): QuoteResult {
  return {
    symbol,
    price: d.c,
    change: d.d || 0,
    changePercent: d.dp || 0,
    high: d.h || d.c,
    low: d.l || d.c,
    open: d.o || d.c,
    previousClose: d.pc || d.c,
  }
}

async function tryFinnhub(symbols: string[], FINNHUB_KEY: string): Promise<{ found: Map<string, QuoteResult>; failed: string[]; ms: number }> {
  if (!FINNHUB_KEY || !canCallFinnhub()) return { found: new Map(), failed: symbols, ms: 0 }
  const start = Date.now()
  const found = new Map<string, QuoteResult>()
  const failed: string[] = []

  const results = await Promise.allSettled(
    symbols.map(async (symbol) => {
      if (!canCallFinnhub()) return null
      recordFinnhubCall()
      const res = await fetchWithTimeout(
        `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${FINNHUB_KEY}`,
        FINNHUB_TIMEOUT,
      )
      if (!res.ok) return null
      const d = await res.json()
      if (!d.c || d.c <= 0) return null
      return { symbol, data: d }
    }),
  )

  for (let i = 0; i < results.length; i++) {
    const r = results[i]
    if (r.status === "fulfilled" && r.value) {
      found.set(r.value.symbol, quoteFromFinnhub(r.value.symbol, r.value.data))
    } else {
      failed.push(symbols[i])
    }
  }

  return { found, failed, ms: Date.now() - start }
}

async function tryYahoo(symbols: string[]): Promise<{ found: Map<string, QuoteResult>; failed: string[]; reason: string }> {
  if (symbols.length === 0) return { found: new Map(), failed: [], reason: "none" }
  const { getQuoteFromChart } = await import("@/lib/api/yahoo-finance")
  const found = new Map<string, QuoteResult>()
  const failed: string[] = []
  let hasTimeout = false

  const results = await Promise.allSettled(symbols.map((s) => getQuoteFromChart(s)))

  for (let i = 0; i < results.length; i++) {
    const r = results[i]
    if (r.status === "fulfilled" && r.value) {
      found.set(r.value.symbol, r.value)
    } else {
      failed.push(symbols[i])
      const reason = r.status === "rejected" ? (r.reason?.name || r.reason?.message || "error") : "no-data"
      if (reason.includes("abort") || reason.includes("timeout") || reason.includes("AbortError")) hasTimeout = true
    }
  }

  return { found, failed, reason: hasTimeout ? "timeout" : failed.length > 0 ? "error" : "none" }
}

export const Route = createFileRoute("/api/quotes")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbols = searchParams.get("symbols")?.split(",").filter(Boolean) || []
        if (symbols.length === 0) return Response.json({})

        const results: Record<string, any> = {}
        const now = Date.now()
        let cachedFresh = new Map<string, any>()
        let upsertFn: ((q: any[]) => Promise<void>) | null = null

        // Phase 1: Cache lookup (isolated — errors don't abort)
        try {
          const mod = await import("@/lib/db/cached-quotes")
          upsertFn = mod.upsertCachedQuotes
          const { fresh, stale } = await mod.getCachedQuotes(symbols)
          cachedFresh = fresh

          for (const [sym, q] of fresh) {
            results[sym] = { symbol: sym, price: q.price, change: q.change, changePercent: q.change_percent, high: q.high, low: q.low, open: q.open, previousClose: q.previous_close }
          }
          for (const [sym, q] of stale) {
            if (!results[sym]) {
              const age = now - new Date(q.updated_at).getTime()
              if (age < STALE_GRACE_MS) {
                results[sym] = { symbol: sym, price: q.price, change: q.change, changePercent: q.change_percent, high: q.high, low: q.low, open: q.open, previousClose: q.previous_close, _stale: true }
              }
            }
          }
        } catch (e: any) {
          console.error("[quotes] cache lookup failed:", e?.message || e)
        }

        // Phase 2: Early return if all symbols covered by cache
        const allCovered = symbols.every((s) => results[s])
        if (allCovered) {
          const freshSymbols = new Set(cachedFresh.keys())
          const missing = symbols.filter((s) => !freshSymbols.has(s))
          if (missing.length === 0) return Response.json(results)
          // Has stale data for all — return immediately, skip API calls
          console.log(`[quotes] ${symbols.length} symbols served from cache (stale: ${missing.length})`)
          return Response.json(results)
        }

        // Phase 3: Fetch missing from Finnhub → Yahoo
        const freshSymbols = new Set(cachedFresh.keys())
        const missing = symbols.filter((s) => !freshSymbols.has(s) && !results[s])
        const freshQuotes: QuoteResult[] = []

        let finnhubResult = { found: new Map<string, QuoteResult>(), failed: [...missing], ms: 0 }
        let yahooResult = { found: new Map<string, QuoteResult>(), failed: [] as string[], reason: "none" }

        try {
          const FINNHUB_KEY = process.env.FINNHUB_API_KEY || ""
          finnhubResult = await tryFinnhub(missing, FINNHUB_KEY)
          for (const [sym, q] of finnhubResult.found) { results[sym] = q; freshQuotes.push(q) }

          yahooResult = await tryYahoo(finnhubResult.failed)
          for (const [sym, q] of yahooResult.found) { results[sym] = q; freshQuotes.push(q) }
        } catch (e: any) {
          console.error("[quotes] API fetch error:", e?.message || e)
        }

        // Phase 4: Cache write
        if (freshQuotes.length > 0 && upsertFn) {
          upsertFn(freshQuotes).catch((e: any) => console.error("[quotes] cache write failed:", e?.message || e))
        }

        // Phase 5: Warnings + log
        const warnings: string[] = []
        for (const s of symbols) { if (!results[s]) warnings.push(s) }
        if (warnings.length > 0) (results as any)._warnings = warnings

        const symbolsLog = IS_DEV ? symbols.join(",") : `${symbols.length} symbols`
        const warningsLog = IS_DEV ? warnings.join(",") : `${warnings.length} items`
        console.log(`[quotes] ${symbolsLog} | Cache: ${cachedFresh.size}F/${symbols.length - cachedFresh.size - missing.length}S | Finnhub: ${finnhubResult.found.size}/${missing.length} (${finnhubResult.ms}ms) | Yahoo: ${yahooResult.found.size}/${finnhubResult.failed.length} (${yahooResult.reason}) | Warnings: [${warningsLog}]`)

        return Response.json(results)
      },
    },
  },
})
