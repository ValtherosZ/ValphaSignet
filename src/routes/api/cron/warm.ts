import { createFileRoute } from "@tanstack/react-router"

const CRON_SECRET = process.env.CRON_SECRET
const WARM_SYMBOLS = ["AAPL", "MSFT", "GOOGL", "AMZN", "NVDA", "META", "TSLA", "BRK.B"]

if (!CRON_SECRET) console.warn("[cron/warm] CRON_SECRET env var not set — endpoint disabled")

function unauthorized() {
  return Response.json({ error: "unauthorized" }, { status: 401 })
}

export const Route = createFileRoute("/api/cron/warm")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!CRON_SECRET) return unauthorized()
        const auth = request.headers.get("authorization") || ""
        if (auth !== `Bearer ${CRON_SECRET}`) return unauthorized()

        const start = Date.now()

        try {
          const { getCachedQuotes, upsertCachedQuotes } = await import("@/lib/db/cached-quotes")
          const { fresh } = await getCachedQuotes(WARM_SYMBOLS)
          const missing = WARM_SYMBOLS.filter((s) => !fresh.has(s))

          let freshCount = fresh.size
          let failedCount = 0

          if (missing.length > 0) {
            const FINNHUB_KEY = process.env.FINNHUB_API_KEY || ""
            const finnhubCalls: number[] = []
            const now = Date.now()
            const canCall = finnhubCalls.filter((t) => now - t < 60_000).length < 55

            const freshQuotes: any[] = []

            if (FINNHUB_KEY && canCall) {
              const results = await Promise.allSettled(
                missing.map(async (symbol) => {
                  const res = await fetch(
                    `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${FINNHUB_KEY}`,
                    { signal: AbortSignal.timeout(5000) },
                  )
                  if (!res.ok) return null
                  const d = await res.json()
                  if (!d.c || d.c <= 0) return null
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
                }),
              )

              for (let i = 0; i < results.length; i++) {
                const r = results[i]
                if (r.status === "fulfilled" && r.value) {
                  freshQuotes.push(r.value)
                } else {
                  failedCount++
                }
              }
            } else {
              failedCount = missing.length
            }

            if (freshQuotes.length > 0) {
              await upsertCachedQuotes(freshQuotes).catch((e: any) =>
                console.error("[cron/warm] cache write failed:", e?.message || e),
              )
              freshCount += freshQuotes.length
            }
          }

          const ms = Date.now() - start
          console.log(`[cron/warm] ${WARM_SYMBOLS.length} symbols | fresh: ${freshCount} | failed: ${failedCount} | ${ms}ms`)
          return Response.json({ ok: true, fresh: freshCount, failed: failedCount, ms })
        } catch (e: any) {
          console.error("[cron/warm] error:", e?.message || e)
          return Response.json({ ok: false, error: e?.message || "unknown" }, { status: 500 })
        }
      },
    },
  },
})
