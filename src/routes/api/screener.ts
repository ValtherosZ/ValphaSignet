import { createFileRoute } from "@tanstack/react-router"

const CACHE_TTL = 60_000
const cache = new Map<string, { data: any; ts: number }>()

const COLUMNS = [
  "name",
  "close",
  "volume",
  "market_cap_basic",
  "price_earnings_ttm",
  "price_book_fq",
  "dividends_yield_current",
  "RSI",
  "change",
  "sector",
  "industry",
  "Perf.W",
  "price_52_week_high",
  "price_52_week_low",
]

interface ScreenerResult {
  symbol: string
  name: string
  price: number
  change: number
  changePercent: number
  volume: number
  marketCap: number | null
  pe: number | null
  pb: number | null
  divYield: number | null
  rsi: number | null
  sector: string | null
  industry: string | null
  weekPerf: number | null
  high52: number | null
  low52: number | null
}

async function fetchScreener(query: string, limit: number): Promise<ScreenerResult[]> {
  const cacheKey = `${query}:${limit}`
  const cached = cache.get(cacheKey)
  if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data

  const trimmed = query.trim()
  const tickers = trimmed.split(",").map(s => s.trim().toUpperCase()).filter(s => /^[A-Z]{1,5}$/.test(s))
  const isTickerLookup = tickers.length > 0 && tickers.every(t => /^[A-Z]{1,5}$/.test(t))

  const body: any = {
    markets: ["america"],
    symbols: { query: { types: [] }, tickers: [] },
    options: { lang: "en" },
    columns: COLUMNS,
    sort: { sortBy: "volume", sortOrder: "desc" },
    range: [0, limit],
    ignore_unknown_fields: false,
  }

  if (isTickerLookup) {
    body.symbols.tickers = tickers.flatMap(t => [`NASDAQ:${t}`, `NYSE:${t}`, `AMEX:${t}`, `OTC:${t}`])
    body.filter = [{ left: "is_primary", operation: "equal", right: true }]
  } else {
    body.filter = [
      { left: "name", operation: "match", right: trimmed },
      { left: "is_primary", operation: "equal", right: true },
    ]
  }

  const res = await fetch("https://scanner.tradingview.com/america/scan", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://www.tradingview.com",
      Referer: "https://www.tradingview.com/",
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) return []

  const json = await res.json()
  const results: ScreenerResult[] = (json.data || []).map((row: any) => {
    const d = row.d
    const close = d[1] ?? 0
    const prevClose = d[8] !== undefined ? close - d[8] : close
    return {
      symbol: row.s?.split(":")[1] || row.s,
      name: d[0] || row.s,
      price: close,
      change: d[8] ?? 0,
      changePercent: prevClose !== 0 ? ((close - prevClose) / prevClose) * 100 : 0,
      volume: d[2] ?? 0,
      marketCap: d[3] ?? null,
      pe: d[4] ?? null,
      pb: d[5] ?? null,
      divYield: d[6] ?? null,
      rsi: d[7] ?? null,
      sector: d[9] ?? null,
      industry: d[10] ?? null,
      weekPerf: d[11] ?? null,
      high52: d[12] ?? null,
      low52: d[13] ?? null,
    }
  })

  cache.set(cacheKey, { data: results, ts: Date.now() })
  return results
}

export const Route = createFileRoute("/api/screener")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const query = (searchParams.get("q") || "").trim()
        const limit = Math.min(parseInt(searchParams.get("limit") || "10") || 10, 50)

        if (!query || query.length < 1) {
          return Response.json({ results: [] })
        }

        try {
          const results = await fetchScreener(query, limit)
          return Response.json({ results })
        } catch (err) {
          return Response.json({ results: [], error: "Screener request failed" }, { status: 500 })
        }
      },
    },
  },
})
