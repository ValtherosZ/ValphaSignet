import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/yf/history")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = searchParams.get("symbol") || "AAPL"
        const range = searchParams.get("range") || "1y"
        const interval = searchParams.get("interval") || "1d"
        try {
          const { getHistory } = await import("@/lib/api/yahoo-finance")
          const data = await getHistory(symbol, range, interval)
          return Response.json(data)
        } catch {
          return Response.json(null)
        }
      },
    },
  },
})
