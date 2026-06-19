import { createFileRoute } from "@tanstack/react-router"

const GO_TIMEOUT = 3000
const YAHOO_TIMEOUT = 5000
const STALE_GRACE_MS = 20 * 60 * 1000
const IS_DEV = typeof process !== "undefined" && process.env.NODE_ENV === "development"

// Finnhub is now called only by the Go gateway; this route proxies to it.
function goUrl(): string {
  return process.env.GO_API_URL || (import.meta.env.VITE_GO_API_URL as string | undefined) || ""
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function quoteFromGo(symbol: string, d: any): QuoteResult {
  return {
    symbol,
    price: d.current,
    change: d.change || 0,
    changePercent: d.percent_change || 0,
    high: d.high || d.current,
    low: d.low || d.current,
    open: d.open || d.current,
    previousClose: d.prev_close || d.current,
  }
}

async function tryGo(
  symbols: string[],
  base: string,
): Promise<{ found: Map<string, QuoteResult>; failed: string[]; ms: number }> {
  if (!base) return { found: new Map(), failed: symbols, ms: 0 }
  const start = Date.now()
  const found = new Map<string, QuoteResult>()
  const failed: string[] = []

  const results = await Promise.allSettled(
    symbols.map(async (symbol) => {
      const res = await fetchWithTimeout(
        `${base}/api/quote?symbol=${encodeURIComponent(symbol)}`,
        GO_TIMEOUT,
      )
      if (!res.ok) return null
      const d = await res.json()
      if (!d.current || d.current <= 0) return null
      return { symbol, data: d }
    }),
  )

  for (let i = 0; i < results.length; i++) {
    const r = results[i]
    if (r.status === "fulfilled" && r.value) {
      found.set(r.value.symbol, quoteFromGo(r.value.symbol, r.value.data))
    } else {
      failed.push(symbols[i])
    }
  }

  return { found, failed, ms: Date.now() - start }
}

async function tryYahoo(
  symbols: string[],
): Promise<{ found: Map<string, QuoteResult>; failed: string[]; reason: string }> {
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
      const reason =
        r.status === "rejected" ? r.reason?.name || r.reason?.message || "error" : "no-data"
      if (reason.includes("abort") || reason.includes("timeout") || reason.includes("AbortError"))
        hasTimeout = true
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

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const results: Record<string, any> = {}
        const now = Date.now()
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let cachedFresh = new Map<string, any>()
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let upsertFn: ((q: any[]) => Promise<void>) | null = null

        // Phase 1: Cache lookup (isolated — errors don't abort)
        try {
          const mod = await import("@/lib/db/cached-quotes")
          upsertFn = mod.upsertCachedQuotes
          const { fresh, stale } = await mod.getCachedQuotes(symbols)
          cachedFresh = fresh

          for (const [sym, q] of fresh) {
            results[sym] = {
              symbol: sym,
              price: q.price,
              change: q.change,
              changePercent: q.change_percent,
              high: q.high,
              low: q.low,
              open: q.open,
              previousClose: q.previous_close,
            }
          }
          for (const [sym, q] of stale) {
            if (!results[sym]) {
              const age = now - new Date(q.updated_at).getTime()
              if (age < STALE_GRACE_MS) {
                results[sym] = {
                  symbol: sym,
                  price: q.price,
                  change: q.change,
                  changePercent: q.change_percent,
                  high: q.high,
                  low: q.low,
                  open: q.open,
                  previousClose: q.previous_close,
                  _stale: true,
                }
              }
            }
          }
        } catch (e: unknown) {
          console.error("[quotes] cache lookup failed:", e)
        }

        // Phase 2: Early return only if ALL symbols have fresh cache
        const allFresh = symbols.every((s) => cachedFresh.has(s))
        if (allFresh) return Response.json(results)

        const missing = symbols.filter((s) => !cachedFresh.has(s))
        const freshQuotes: QuoteResult[] = []

        let goResult = { found: new Map<string, QuoteResult>(), failed: [...missing], ms: 0 }
        let yahooResult = { found: new Map<string, QuoteResult>(), failed: [] as string[], reason: "none" }

        try {
          goResult = await tryGo(missing, goUrl())
          for (const [sym, q] of goResult.found) {
            results[sym] = q
            freshQuotes.push(q)
          }

          yahooResult = await tryYahoo(goResult.failed)
          for (const [sym, q] of yahooResult.found) {
            results[sym] = q
            freshQuotes.push(q)
          }
        } catch (e: unknown) {
          console.error("[quotes] API fetch error:", e)
        }

        // Phase 3: Cache write
        if (freshQuotes.length > 0 && upsertFn) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          upsertFn(freshQuotes).catch((e: any) =>
            console.error("[quotes] cache write failed:", e?.message || e),
          )
        }

        // Phase 4: Warnings + log
        const warnings: string[] = []
        for (const s of symbols) {
          if (!results[s]) warnings.push(s)
        }
        if (warnings.length > 0) (results as Record<string, unknown>)._warnings = warnings

        const symbolsLog = IS_DEV ? symbols.join(",") : `${symbols.length} symbols`
        const warningsLog = IS_DEV ? warnings.join(",") : `${warnings.length} items`
        const staleCount = symbols.filter((s) => results[s]?._stale).length
        console.log(
          `[quotes] ${symbolsLog} | Cache: ${cachedFresh.size}F/${staleCount}S | Go: ${goResult.found.size}/${missing.length} (${goResult.ms}ms) | Yahoo: ${yahooResult.found.size}/${goResult.failed.length} (${yahooResult.reason}) | Warnings: [${warningsLog}]`,
        )

        return Response.json(results)
      },
    },
  },
})
