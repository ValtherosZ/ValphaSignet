import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/yf/earnings")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = searchParams.get("symbol") || "AAPL"
        try {
          const { getEarnings } = await import("@/lib/api/yahoo-finance")
          const data = await getEarnings(symbol)
          return Response.json(data)
        } catch {
          return Response.json(null)
        }
      },
    },
  },
})
