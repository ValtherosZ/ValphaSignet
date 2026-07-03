const YF_BASE = "https://query1.finance.yahoo.com"

let crumbCache: { crumb: string; cookie: string; ts: number } | null = null

async function fetchCrumb(): Promise<{ crumb: string; cookie: string }> {
  const res = await fetch(`${YF_BASE}/`, { redirect: "follow" })
  const cookie = res.headers.getSetCookie?.().join("; ") || ""
  const html = await res.text()
  const crumbMatch = html.match(/"CrumbStore":\{"crumb":"([^"]+)"\}/)
  const crumb = crumbMatch?.[1] || ""
  return { crumb, cookie }
}

async function getCrumb(): Promise<{ crumb: string; cookie: string }> {
  if (crumbCache && Date.now() - crumbCache.ts < 3600000 && crumbCache.crumb) {
    return { crumb: crumbCache.crumb, cookie: crumbCache.cookie }
  }

  let result = await fetchCrumb()

  if (!result.crumb) {
    await new Promise((r) => setTimeout(r, 500))
    result = await fetchCrumb()
  }

  if (!result.crumb) {
    crumbCache = null
    throw new Error("Yahoo Finance: failed to obtain crumb")
  }

  crumbCache = { ...result, ts: Date.now() }
  return result
}

async function yfFetch(path: string, params: Record<string, string> = {}): Promise<any> {
  let crumb = ""
  let cookie = ""
  try {
    const c = await getCrumb()
    crumb = c.crumb
    cookie = c.cookie
  } catch {}
  const url = new URL(`${YF_BASE}${path}`)
  if (crumb) url.searchParams.set("crumb", crumb)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(5000),
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      ...(cookie ? { Cookie: cookie } : {}),
    },
  })
  if (!res.ok) {
    crumbCache = null
    throw new Error(`Yahoo Finance ${res.status}: ${await res.text().catch(() => "")}`)
  }
  return res.json()
}

export interface OHLCVCandle {
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface RawCandle {
  date: string
  open: number | null
  high: number | null
  low: number | null
  close: number | null
  volume: number | null
}

const RANGE_MAP: Record<string, { resolution: string; days: number }> = {
  "5d": { resolution: "15", days: 5 },
  "1mo": { resolution: "60", days: 30 },
  "3mo": { resolution: "D", days: 90 },
  "6mo": { resolution: "D", days: 180 },
  "1y": { resolution: "D", days: 365 },
  "5y": { resolution: "W", days: 1825 },
}

export function cleanCandles(raw: RawCandle[]): OHLCVCandle[] {
  let lastVol = 0
  const out: OHLCVCandle[] = []
  for (const r of raw) {
    const volNum = typeof r.volume === "number" && Number.isFinite(r.volume) ? r.volume : null
    if (volNum !== null) lastVol = volNum
    const o = r.open, h = r.high, l = r.low, c = r.close
    const ohlcOk = [o, h, l, c].every((v) => typeof v === "number" && Number.isFinite(v)) && (c as number) > 0
    if (!ohlcOk) continue
    out.push({ date: r.date, open: o as number, high: h as number, low: l as number, close: c as number, volume: lastVol })
  }
  return out
}

async function getHistoryFinnhub(symbol: string, range = "1y"): Promise<OHLCVCandle[]> {
  const key = typeof process !== "undefined" ? process.env.FINNHUB_API_KEY : ""
  if (!key) return []
  const cfg = RANGE_MAP[range] || RANGE_MAP["1y"]
  const to = Math.floor(Date.now() / 1000)
  const from = Math.floor((Date.now() - cfg.days * 86400000) / 1000)
  const res = await fetch(
    `https://finnhub.io/api/v1/stock/candle?symbol=${encodeURIComponent(symbol)}&resolution=${cfg.resolution}&from=${from}&to=${to}&token=${key}`
  )
  if (!res.ok) return []
  const data = await res.json()
  if (data.s !== "ok" || !data.t) return []
  const raw: RawCandle[] = data.t.map((t: number, i: number) => ({
    date: new Date(t * 1000).toISOString().split("T")[0],
    open: data.o?.[i] ?? null,
    high: data.h?.[i] ?? null,
    low: data.l?.[i] ?? null,
    close: data.c?.[i] ?? null,
    volume: data.v?.[i] ?? null,
  }))
  return cleanCandles(raw)
}

export async function getHistory(symbol: string, range = "1y", interval = "1d"): Promise<OHLCVCandle[]> {
  try {
    const data = await yfFetch("/v8/finance/chart/" + symbol, { range, interval })
    const result = data?.chart?.result?.[0]
    if (!result) return []
    const timestamps: number[] = result.timestamp || []
    const q = result.indicators?.quote?.[0] || {}
    const raw: RawCandle[] = timestamps.map((t, i) => ({
      date: new Date(t * 1000).toISOString().split("T")[0],
      open: q.open?.[i] ?? null,
      high: q.high?.[i] ?? null,
      low: q.low?.[i] ?? null,
      close: q.close?.[i] ?? null,
      volume: q.volume?.[i] ?? null,
    }))
    const candles = cleanCandles(raw)
    if (candles.length > 0) return candles
  } catch {}
  try {
    const candles = await getHistoryFinnhub(symbol, range)
    if (candles.length > 0) return candles
  } catch {}
  return []
}

export async function getQuoteFromChart(symbol: string): Promise<{
  symbol: string
  price: number
  change: number
  changePercent: number
  high: number
  low: number
  open: number
  previousClose: number
} | null> {
  try {
    const data = await yfFetch("/v8/finance/chart/" + symbol, { range: "1d", interval: "1d" })
    const result = data?.chart?.result?.[0]
    if (!result) return null
    const meta = result.meta || {}
    const q = result.indicators?.quote?.[0] || {}
    const closes: number[] = q.close || []
    const price = meta.regularMarketPrice || closes[closes.length - 1] || 0
    if (price <= 0) return null
    const prevClose = meta.chartPreviousClose || meta.previousClose || closes[closes.length - 2] || price
    const change = price - prevClose
    const changePercent = prevClose !== 0 ? (change / prevClose) * 100 : 0
    return {
      symbol,
      price,
      change,
      changePercent,
      high: meta.regularMarketDayHigh || q.high?.[q.high.length - 1] || price,
      low: meta.regularMarketDayLow || q.low?.[q.low.length - 1] || price,
      open: meta.regularMarketOpen || q.open?.[q.open.length - 1] || price,
      previousClose: prevClose,
    }
  } catch {
    return null
  }
}

export async function getRecommendations(symbol: string): Promise<any[]> {
  try {
    const data = await yfFetch("/v6/finance/recommendationsbysymbol/" + symbol)
    return data?.finance?.result?.[0]?.recommendedSymbols || []
  } catch {
    return []
  }
}

export async function getEarnings(symbol: string): Promise<any> {
  try {
    const data = await yfFetch("/v6/finance/upgradeDowngrade", { symbol })
    return data?.upgradeDowngrade?.history || []
  } catch {
    return []
  }
}

export async function getNews(symbol: string): Promise<any[]> {
  try {
    const data = await yfFetch("/v2/finance/news", { s: symbol })
    return data?.data?.items?.slice(0, 10) || []
  } catch {
    return []
  }
}

export async function getFinancials(symbol: string): Promise<any> {
  try {
    const data = await yfFetch("/v10/finance/quoteSummary/" + symbol, {
      modules: "financialData,earningsHistory,incomeStatementHistory,balanceSheetHistory,defaultKeyStatistics",
    })
    return data?.quoteSummary?.result?.[0] || {}
  } catch {
    return {}
  }
}
