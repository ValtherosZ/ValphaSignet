import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/fmp/earnings-calendar")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const from = searchParams.get("from") || new Date().toISOString().split("T")[0]
        const to = searchParams.get("to") || new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0]
        try {
          const { getEarningsCalendar } = await import("@/lib/api/fmp")
          const data = await getEarningsCalendar(from, to)
          return Response.json(data)
        } catch {
          return Response.json([])
        }
      },
    },
  },
})
