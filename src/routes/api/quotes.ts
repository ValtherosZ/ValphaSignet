import { createFileRoute } from "@tanstack/react-router"

const finnhubCalls: number[] = []
const FINNHUB_RATE_LIMIT = 55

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

const MAX_STALE_MS = 5 * 60 * 1000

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

export const Route = createFileRoute("/api/quotes")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbols = searchParams.get("symbols")?.split(",").filter(Boolean) || []
        if (symbols.length === 0) return Response.json({})

        const { getCachedQuotes, upsertCachedQuotes } = await import("@/lib/db/cached-quotes")
        const { fresh, stale } = await getCachedQuotes(symbols)

        const results: Record<string, any> = {}
        const now = Date.now()

        for (const [sym, q] of fresh) {
          results[sym] = {
            symbol: sym, price: q.price, change: q.change,
            changePercent: q.change_percent, high: q.high, low: q.low,
            open: q.open, previousClose: q.previous_close,
          }
        }

        for (const [sym, q] of stale) {
          if (!results[sym] && now - new Date(q.updated_at).getTime() < MAX_STALE_MS) {
            results[sym] = {
              symbol: sym, price: q.price, change: q.change,
              changePercent: q.change_percent, high: q.high, low: q.low,
              open: q.open, previousClose: q.previous_close,
            }
          }
        }

        const freshSymbols = new Set(fresh.keys())
        const staleSymbols = symbols.filter((s) => !freshSymbols.has(s))
        if (staleSymbols.length === 0) return Response.json(results)

        const freshQuotes: QuoteResult[] = []

        // --- Finnhub (Primary) ---
        const FINNHUB_KEY = process.env.FINNHUB_API_KEY || ""
        const missingAfterFinnhub: string[] = []

        if (FINNHUB_KEY && canCallFinnhub()) {
          const symbolsToFetch = staleSymbols.filter(() => canCallFinnhub())
          const finnhubResults = await Promise.allSettled(
            symbolsToFetch.map(async (symbol) => {
              if (!canCallFinnhub()) return null
              recordFinnhubCall()
              if (!canCallFinnhub()) return null
              try {
                const res = await fetch(
                  `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${FINNHUB_KEY}`,
                )
                if (!res.ok) return null
                const d = await res.json()
                if (!d.c || d.c <= 0) return null
                return {
                  symbol, price: d.c, change: d.d || 0, changePercent: d.dp || 0,
                  high: d.h || d.c, low: d.l || d.c, open: d.o || d.c, previousClose: d.pc || d.c,
                } as QuoteResult
              } catch {
                return null
              }
            }),
          )

          for (let i = 0; i < finnhubResults.length; i++) {
            const r = finnhubResults[i]
            if (r.status === "fulfilled" && r.value) {
              const quote = r.value
              results[quote.symbol] = quote
              freshQuotes.push(quote)
            } else {
              missingAfterFinnhub.push(symbolsToFetch[i])
            }
          }
        } else {
          missingAfterFinnhub.push(...staleSymbols)
        }

        // --- Yahoo v8 chart (Fallback 1) ---
        const missingAfterYahoo: string[] = []

        if (missingAfterFinnhub.length > 0) {
          const { getQuoteFromChart } = await import("@/lib/api/yahoo-finance")
          const yahooResults = await Promise.allSettled(
            missingAfterFinnhub.map((symbol) => getQuoteFromChart(symbol)),
          )

          for (let i = 0; i < yahooResults.length; i++) {
            const r = yahooResults[i]
            if (r.status === "fulfilled" && r.value) {
              const quote = r.value
              results[quote.symbol] = quote
              freshQuotes.push(quote)
            } else {
              missingAfterYahoo.push(missingAfterFinnhub[i])
            }
          }
        }

        // --- Cache update ---
        if (freshQuotes.length > 0) {
          await upsertCachedQuotes(freshQuotes).catch(() => {})
        }

        // --- Warnings (Demo fallback 2) ---
        const warnings: string[] = []
        for (const s of symbols) {
          if (!results[s]) warnings.push(s)
        }
        if (warnings.length > 0) (results as any)._warnings = warnings

        return Response.json(results)
      },
    },
  },
})
