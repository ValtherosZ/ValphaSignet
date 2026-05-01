import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/fmp/dcf")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = searchParams.get("symbol") || "AAPL"
        const { getDCF } = await import("@/lib/api/fmp")
        const data = await getDCF(symbol)
        return Response.json(data)
      },
    },
  },
})
