import { createFileRoute } from "@tanstack/react-router"

// Fresh quote for the live price chart, now proxied through the Go gateway
// (Finnhub is called only by Go; the key never leaves the server). The Go
// endpoint returns a cleaned Quote; we map it onto the legacy client contract
// { symbol, price, change, changePercent } so existing consumers are unchanged.
function goUrl(): string {
  return process.env.GO_API_URL || (import.meta.env.VITE_GO_API_URL as string | undefined) || ""
}

export const Route = createFileRoute("/api/finnhub/quote")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = (searchParams.get("symbol") || "AAPL").trim().toUpperCase()

        const empty = Response.json(
          { symbol, price: null, change: null, changePercent: null },
          { status: 502 },
        )

        const base = goUrl()
        if (!base) return empty

        try {
          const res = await fetch(
            `${base}/api/quote?symbol=${encodeURIComponent(symbol)}`,
            { signal: AbortSignal.timeout(3000) },
          )
          if (!res.ok) return empty
          const d = (await res.json()) as {
            current?: number
            change?: number
            percent_change?: number
          }
          if (typeof d.current !== "number" || d.current <= 0) return empty
          return Response.json({
            symbol,
            price: d.current,
            change: d.change ?? 0,
            changePercent: d.percent_change ?? 0,
          })
        } catch {
          return empty
        }
      },
    },
  },
})
