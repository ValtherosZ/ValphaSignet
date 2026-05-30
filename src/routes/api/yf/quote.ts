import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/yf/quote")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbols = (searchParams.get("symbols") || "AAPL").split(",").filter(Boolean)
        try {
          const { getQuoteFromChart } = await import("@/lib/api/yahoo-finance")
          const results = await Promise.allSettled(symbols.map((s) => getQuoteFromChart(s)))
          const data = results
            .map((r, i) => (r.status === "fulfilled" && r.value ? { symbol: symbols[i], ...r.value } : null))
            .filter(Boolean)
          return Response.json(data)
        } catch {
          return Response.json({})
        }
      },
    },
  },
})
