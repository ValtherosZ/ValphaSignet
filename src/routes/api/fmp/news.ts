import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/fmp/news")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = searchParams.get("symbol") || undefined
        try {
          const { getFMPNews } = await import("@/lib/api/fmp")
          const data = await getFMPNews(symbol)
          return Response.json(data)
        } catch {
          return Response.json([])
        }
      },
    },
  },
})
