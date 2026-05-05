import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/fmp/profile")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = searchParams.get("symbol") || "AAPL"
        try {
          const { getCompanyProfile } = await import("@/lib/api/fmp")
          const data = await getCompanyProfile(symbol)
          return Response.json(data)
        } catch {
          return Response.json(null)
        }
      },
    },
  },
})
