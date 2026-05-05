import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/yf/recommendations")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = searchParams.get("symbol") || "AAPL"
        try {
          const { getRecommendations } = await import("@/lib/api/yahoo-finance")
          const data = await getRecommendations(symbol)
          return Response.json(data)
        } catch {
          return Response.json(null)
        }
      },
    },
  },
})
