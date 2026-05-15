import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/quotes")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbols = searchParams.get("symbols")?.split(",").filter(Boolean) || []

        const FINNHUB_KEY = process.env.FINNHUB_API_KEY || "demo"

        if (FINNHUB_KEY === "demo" || symbols.length === 0) {
          return Response.json({})
        }

        const { getCachedQuotes, upsertCachedQuotes } = await import("@/lib/db/cached-quotes")

        const cached = await getCachedQuotes(symbols)

        const staleSymbols = symbols.filter((s) => !cached.has(s))

        const results: Record<string, any> = {}

        for (const [sym, q] of cached) {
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

        if (staleSymbols.length > 0) {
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

          await Promise.allSettled(
            staleSymbols.map(async (symbol) => {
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

          if (freshQuotes.length > 0) {
            await upsertCachedQuotes(freshQuotes).catch(() => {})
          }
        }

        return Response.json(results)
      },
    },
  },
})
