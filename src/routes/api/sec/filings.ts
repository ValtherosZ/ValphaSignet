import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/sec/filings")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = searchParams.get("symbol") || "AAPL"
        const form = searchParams.get("form") || undefined
        const limit = parseInt(searchParams.get("limit") || "10")
        try {
          const { getFilings } = await import("@/lib/api/sec-edgar")
          const data = await getFilings(symbol, form, limit)
          return Response.json(data)
        } catch {
          return Response.json([])
        }
      },
    },
  },
})
