import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/yf/quote")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbols = (searchParams.get("symbols") || "AAPL").split(",").filter(Boolean)
        try {
          const { getQuote } = await import("@/lib/api/yahoo-finance")
          const data = await getQuote(symbols)
          return Response.json(data)
        } catch {
          return Response.json({})
        }
      },
    },
  },
})
