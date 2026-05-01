import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/sec/facts")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = searchParams.get("symbol") || "AAPL"
        const { getCompanyFacts } = await import("@/lib/api/sec-edgar")
        const data = await getCompanyFacts(symbol)
        return Response.json(data)
      },
    },
  },
})
