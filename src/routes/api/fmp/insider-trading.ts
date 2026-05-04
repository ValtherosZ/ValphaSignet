import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/fmp/insider-trading")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = searchParams.get("symbol") || "AAPL"
        try {
          const { getInsiderTrading } = await import("@/lib/api/fmp")
          const data = await getInsiderTrading(symbol)
          return Response.json(data)
        } catch {
          return Response.json([])
        }
      },
    },
  },
})
