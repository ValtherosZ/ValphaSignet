import { createFileRoute } from "@tanstack/react-router"

// Fresh (uncached) Finnhub quote for the live price chart.
// Returns just the price fields so the chart updates every few seconds.
// The API key stays server-side; the client never sees it.
export const Route = createFileRoute("/api/finnhub/quote")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = (searchParams.get("symbol") || "AAPL").trim().toUpperCase()
        const FINNHUB_KEY = process.env.FINNHUB_API_KEY || ""

        const empty = Response.json(
          { symbol, price: null, change: null, changePercent: null },
          { status: 502 },
        )
        if (!FINNHUB_KEY) return empty

        try {
          const res = await fetch(
            `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${FINNHUB_KEY}`,
            { signal: AbortSignal.timeout(3000) },
          )
          if (!res.ok) return empty
          const d = (await res.json()) as { c?: number; d?: number; dp?: number }
          if (typeof d.c !== "number" || d.c <= 0) return empty
          return Response.json({
            symbol,
            price: d.c,
            change: d.d ?? 0,
            changePercent: d.dp ?? 0,
          })
        } catch {
          return empty
        }
      },
    },
  },
})
