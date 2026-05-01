import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/fred/dashboard")({
  server: {
    handlers: {
      GET: async () => {
        const { getEconomicDashboard } = await import("@/lib/api/fred")
        const data = await getEconomicDashboard()
        return Response.json(data)
      },
    },
  },
})
