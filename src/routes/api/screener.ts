import { createFileRoute } from "@tanstack/react-router"

const CACHE_TTL = 60_000
const cache = new Map<string, { data: any; ts: number }>()

const COLUMNS = [
  "name",
  "description",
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

interface SectorAggregate {
  sector: string
  avgChangePercent: number
  avgPe: number | null
  totalMarketCap: number
  stockCount: number
  topStocks: { symbol: string; name: string; changePercent: number }[]
}

async function tvScan(body: any): Promise<any[]> {
  try {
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
    if (json.error) {
      console.error("TradingView error:", json.error, "for body:", JSON.stringify(body).slice(0, 200))
      return []
    }
    return json.data || []
  } catch (e) {
    console.error("TradingView fetch error:", (e as Error).message)
    return []
  }
}

function parseRow(row: any): ScreenerResult {
  const d = row.d
  const close = d[2] ?? 0
  const change = d[9] ?? 0
  const prevClose = close - change
  return {
    symbol: row.s?.split(":")[1] || row.s,
    name: d[1] || d[0] || row.s,
    price: close,
    change,
    changePercent: prevClose !== 0 ? (change / prevClose) * 100 : 0,
    volume: d[3] ?? 0,
    marketCap: d[4] ?? null,
    pe: d[5] ?? null,
    pb: d[6] ?? null,
    divYield: d[7] ?? null,
    rsi: d[8] ?? null,
    sector: d[10] ?? null,
    industry: d[11] ?? null,
    weekPerf: d[12] ?? null,
    high52: d[13] ?? null,
    low52: d[14] ?? null,
  }
}

const knownAliases: Record<string, string[]> = {
  "apple": ["AAPL"], "tesla": ["TSLA"], "google": ["GOOGL", "GOOG"],
  "microsoft": ["MSFT"], "amazon": ["AMZN"], "meta": ["META"],
  "nvidia": ["NVDA"], "netflix": ["NFLX"], "intel": ["INTC"],
  "amd": ["AMD"], "disney": ["DIS"], "palantir": ["PLTR"],
  "berkshire": ["BRK.B", "BRK.A"],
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

  const alias = knownAliases[trimmed.toLowerCase()]
  let rows: any[] = []

  if (isTickerLookup) {
    body.symbols.tickers = tickers.flatMap(t => [`NASDAQ:${t}`, `NYSE:${t}`, `AMEX:${t}`, `OTC:${t}`])
    body.filter = [{ left: "is_primary", operation: "equal", right: true }]
    rows = await tvScan(body)
  } else if (alias) {
    const aliasBody = JSON.parse(JSON.stringify(body))
    aliasBody.symbols.tickers = alias.flatMap(t => [`NASDAQ:${t}`, `NYSE:${t}`, `AMEX:${t}`, `OTC:${t}`])
    aliasBody.filter = [{ left: "is_primary", operation: "equal", right: true }]
    rows = await tvScan(aliasBody)
  } else {
    body.filter = [
      { left: "description", operation: "match", right: trimmed.toLowerCase() },
      { left: "is_primary", operation: "equal", right: true },
    ]
    rows = await tvScan(body)
    if (rows.length === 0) {
      body.filter = [
        { left: "name", operation: "match", right: trimmed.toUpperCase() },
        { left: "is_primary", operation: "equal", right: true },
      ]
      rows = await tvScan(body)
    }
    if (rows.length === 0 && trimmed.length <= 5) {
      body.symbols.tickers = [`NASDAQ:${trimmed.toUpperCase()}`, `NYSE:${trimmed.toUpperCase()}`, `AMEX:${trimmed.toUpperCase()}`]
      body.filter = [{ left: "is_primary", operation: "equal", right: true }]
      rows = await tvScan(body)
    }
  }
  const results = rows.map(parseRow)
  cache.set(cacheKey, { data: results, ts: Date.now() })
  return results
}

async function fetchSectors(): Promise<SectorAggregate[]> {
  const cacheKey = "__sectors__"
  const cached = cache.get(cacheKey)
  if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data

  const body: any = {
    markets: ["america"],
    symbols: { query: { types: [] }, tickers: [] },
    options: { lang: "en" },
    columns: COLUMNS,
    sort: { sortBy: "market_cap_basic", sortOrder: "desc" },
    range: [0, 150],
    ignore_unknown_fields: false,
    filter: [
      { left: "is_primary", operation: "equal", right: true },
      { left: "market_cap_basic", operation: "nempty" },
      { left: "sector", operation: "nempty" },
    ],
  }

  const rows = await tvScan(body)
  const stocks = rows.map(parseRow)

  const sectorMap = new Map<string, {
    changes: number[]
    pes: number[]
    totalCap: number
    count: number
    stocks: { symbol: string; name: string; changePercent: number }[]
  }>()

  for (const s of stocks) {
    if (!s.sector) continue
    const sec = sectorMap.get(s.sector) || {
      changes: [], pes: [], totalCap: 0, count: 0,
      stocks: [],
    }
    sec.changes.push(s.changePercent)
    if (s.pe != null && s.pe > 0) sec.pes.push(s.pe)
    sec.totalCap += s.marketCap || 0
    sec.count++
    if (sec.stocks.length < 3) {
      sec.stocks.push({ symbol: s.symbol, name: s.name, changePercent: s.changePercent })
    }
    sectorMap.set(s.sector, sec)
  }

  const results: SectorAggregate[] = Array.from(sectorMap.entries()).map(([sector, d]) => ({
    sector,
    avgChangePercent: d.changes.reduce((a, b) => a + b, 0) / d.changes.length,
    avgPe: d.pes.length > 0 ? d.pes.reduce((a, b) => a + b, 0) / d.pes.length : null,
    totalMarketCap: d.totalCap,
    stockCount: d.count,
    topStocks: d.stocks,
  })).sort((a, b) => b.totalMarketCap - a.totalMarketCap)

  cache.set(cacheKey, { data: results, ts: Date.now() })
  return results
}

async function fetchMovers(count: number): Promise<{ gainers: ScreenerResult[]; losers: ScreenerResult[] }> {
  const cacheKey = `__movers__${count}`
  const cached = cache.get(cacheKey)
  if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data

  const base: any = {
    markets: ["america"],
    symbols: { query: { types: [] }, tickers: [] },
    options: { lang: "en" },
    columns: COLUMNS,
    range: [0, count],
    ignore_unknown_fields: false,
    filter: [
      { left: "is_primary", operation: "equal", right: true },
      { left: "market_cap_basic", operation: "egreater", right: 2e9 },
      { left: "close", operation: "egreater", right: 5 },
    ],
  }

  const [gainerRows, loserRows] = await Promise.all([
    tvScan({ ...base, sort: { sortBy: "change", sortOrder: "desc" } }),
    tvScan({ ...base, sort: { sortBy: "change", sortOrder: "asc" } }),
  ])

  const results = {
    gainers: gainerRows.map(parseRow),
    losers: loserRows.map(parseRow),
  }

  cache.set(cacheKey, { data: results, ts: Date.now() })
  return results
}

export const Route = createFileRoute("/api/screener")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const mode = searchParams.get("mode")
        const query = (searchParams.get("q") || "").trim()
        const limit = Math.min(parseInt(searchParams.get("limit") || "10") || 10, 50)

        try {
          if (mode === "sectors") {
            const sectors = await fetchSectors()
            return Response.json({ sectors })
          }
          if (mode === "movers") {
            const movers = await fetchMovers(limit)
            return Response.json(movers)
          }

          if (!query || query.length < 1) {
            return Response.json({ results: [] })
          }
          const results = await fetchScreener(query, limit)
          return Response.json({ results, _debug: { q: query, alias: !!knownAliases[query.trim().toLowerCase()] } })
        } catch {
          return Response.json({ results: [], error: "Screener request failed" }, { status: 500 })
        }
      },
    },
  },
})
