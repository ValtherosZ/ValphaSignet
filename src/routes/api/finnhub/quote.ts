import { createFileRoute } from "@tanstack/react-router"

// Fresh quote for the live price chart. Resolved server-side via Yahoo
// Finance chart API. We preserve the legacy client contract
// { symbol, price, change, changePercent } so existing consumers are unchanged.
export const Route = createFileRoute("/api/finnhub/quote")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = (searchParams.get("symbol") || "AAPL").trim().toUpperCase()

        try {
          const { getQuoteFromChart } = await import("@/lib/api/yahoo-finance")
          const q = await getQuoteFromChart(symbol)
          if (!q || q.price <= 0) {
            return Response.json(
              { symbol, price: null, change: null, changePercent: null },
              { status: 502 },
            )
          }
          return Response.json({
            symbol: q.symbol,
            price: q.price,
            change: q.change,
            changePercent: q.changePercent,
          })
        } catch {
          return Response.json(
            { symbol, price: null, change: null, changePercent: null },
            { status: 502 },
          )
        }
      },
    },
  },
})
