import { createFileRoute } from "@tanstack/react-router"

const CACHE_TTL = 300_000
let cache: { data: any[]; ts: number } | null = null

export const Route = createFileRoute("/api/market-news")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const limit = Math.min(parseInt(searchParams.get("limit") || "15") || 15, 30)

        if (cache && Date.now() - cache.ts < CACHE_TTL) {
          return Response.json(cache.data.slice(0, limit))
        }

        const FINNHUB_KEY = process.env.FINNHUB_API_KEY || "demo"
        const res = await fetch(`https://finnhub.io/api/v1/news?category=general&token=${FINNHUB_KEY}`)

        if (!res.ok) return Response.json([])

        const raw = await res.json()
        const items = (Array.isArray(raw) ? raw : []).map((n: any) => ({
          headline: n.headline || "",
          source: n.source || "",
          url: n.url || "",
          image: n.image || "",
          datetime: n.datetime,
          summary: n.summary || "",
          related: n.related || "",
        }))

        cache = { data: items, ts: Date.now() }
        return Response.json(items.slice(0, limit))
      },
    },
  },
})
