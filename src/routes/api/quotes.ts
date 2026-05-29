import { createFileRoute } from "@tanstack/react-router"

const finnhubCalls: number[] = []
const FINNHUB_RATE_LIMIT = 55

function canCallFinnhub(): boolean {
  const now = Date.now()
  while (finnhubCalls.length > 0 && now - finnhubCalls[0] > 60_000) {
    finnhubCalls.shift()
  }
  return finnhubCalls.length < FINNHUB_RATE_LIMIT
}

function recordFinnhubCall() {
  finnhubCalls.push(Date.now())
}

function normalizeSymbol(s: string): string {
  return s.replace(/\.[A-Z]+$/, "").toUpperCase()
}

const MAX_STALE_MS = 5 * 60 * 1000

export const Route = createFileRoute("/api/quotes")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbols = searchParams.get("symbols")?.split(",").filter(Boolean) || []

        if (symbols.length === 0) return Response.json({})

        const { getCachedQuotes, upsertCachedQuotes } = await import("@/lib/db/cached-quotes")
        const { fresh, stale } = await getCachedQuotes(symbols)

        const now = Date.now()
        const results: Record<string, any> = {}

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
            if (age < MAX_STALE_MS) {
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
          }
        }

        const freshSymbols = new Set(fresh.keys())
        const staleSymbols = symbols.filter((s) => !freshSymbols.has(s))

        if (staleSymbols.length === 0) return Response.json(results)

        const freshQuotes: Array<{
          symbol: string
          price: number
          change: number
          changePercent: number
          high: number
          low: number
          open: number
          previousClose: number
        }> = []

        const missingAfterYahoo: string[] = []

        try {
          const { getQuote } = await import("@/lib/api/yahoo-finance")
          const yfData = await getQuote(staleSymbols)

          for (const q of yfData) {
            const sym = q.symbol
            const matchSymbol = staleSymbols.find((s) => normalizeSymbol(s) === normalizeSymbol(sym))
            if (!matchSymbol) continue
            const price = q.regularMarketPrice ?? q.regularMarketOpen ?? 0
            if (price > 0) {
              const quote = {
                symbol: matchSymbol,
                price,
                change: q.regularMarketChange ?? 0,
                changePercent: q.regularMarketChangePercent ?? 0,
                high: q.regularMarketDayHigh ?? price,
                low: q.regularMarketDayLow ?? price,
                open: q.regularMarketOpen ?? price,
                previousClose: q.regularMarketPreviousClose ?? price,
              }
              results[matchSymbol] = quote
              freshQuotes.push(quote)
            }
          }

          const foundSymbols = new Set(
            yfData
              .map((q: any) => staleSymbols.find((s) => normalizeSymbol(s) === normalizeSymbol(q.symbol)))
              .filter(Boolean) as string[]
          )
          for (const s of staleSymbols) {
            if (!foundSymbols.has(s) && !results[s]) {
              missingAfterYahoo.push(s)
            }
          }
        } catch {
          missingAfterYahoo.push(...staleSymbols)
        }

        if (missingAfterYahoo.length > 0 && canCallFinnhub()) {
          const FINNHUB_KEY = process.env.FINNHUB_API_KEY || "demo"
          if (FINNHUB_KEY !== "demo") {
            const symbolsToFetch = missingAfterYahoo.slice(0, Math.min(missingAfterYahoo.length, FINNHUB_RATE_LIMIT - finnhubCalls.length))
            await Promise.allSettled(
              symbolsToFetch.map(async (symbol) => {
                if (!canCallFinnhub()) return
                recordFinnhubCall()
                if (!canCallFinnhub()) return
                try {
                  const res = await fetch(
                    `https://finnhub.io/api/v1/quote?symbol=${symbol}&token=${FINNHUB_KEY}`,
                  )
                  if (res.ok) {
                    const d = await res.json()
                    if (d.c) {
                      const quote = {
                        symbol,
                        price: d.c,
                        change: d.d,
                        changePercent: d.dp,
                        high: d.h,
                        low: d.l,
                        open: d.o,
                        previousClose: d.pc,
                      }
                      results[symbol] = quote
                      freshQuotes.push(quote)
                    }
                  }
                } catch {}
              }),
            )
          }
        }

        if (freshQuotes.length > 0) {
          await upsertCachedQuotes(freshQuotes).catch(() => {})
        }

        const warnings: string[] = []
        for (const s of symbols) {
          if (!results[s]) warnings.push(s)
        }

        if (warnings.length > 0) {
          (results as any)._warnings = warnings
        }

        return Response.json(results)
      },
    },
  },
})
