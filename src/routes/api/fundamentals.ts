import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/fundamentals")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbols = searchParams.get("symbols")?.split(",").filter(Boolean) || []
        const { getLatestFundamentals } = await import("@/lib/db/market-data")
        const map = await getLatestFundamentals(symbols)
        const result: Record<string, any> = {}
        map.forEach((v, k) => { result[k] = v })
        return Response.json(result)
      },
    },
  },
})
