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

  crumbCache = { ...result, ts: Date.now() }
  return result
}

async function yfFetch(path: string, params: Record<string, string> = {}): Promise<any> {
  const { crumb, cookie } = await getCrumb()
  const url = new URL(`${YF_BASE}${path}`)
  if (crumb) url.searchParams.set("crumb", crumb)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)

  const res = await fetch(url.toString(), {
    headers: {
      "User-Agent": "Mozilla/5.0 (ValphaSignet Dashboard)",
      Cookie: cookie,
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

export async function getHistory(symbol: string, range = "1y", interval = "1d"): Promise<OHLCVCandle[]> {
  const data = await yfFetch("/v8/finance/chart/" + symbol, { range, interval })
  const result = data?.chart?.result?.[0]
  if (!result) return []
  const timestamps: number[] = result.timestamp || []
  const q = result.indicators?.quote?.[0] || {}
  return timestamps.map((t, i) => ({
    date: new Date(t * 1000).toISOString().split("T")[0],
    open: q.open?.[i] ?? 0,
    high: q.high?.[i] ?? 0,
    low: q.low?.[i] ?? 0,
    close: q.close?.[i] ?? 0,
    volume: q.volume?.[i] ?? 0,
  }))
}

export async function getQuote(symbols: string[]): Promise<any[]> {
  try {
    const data = await yfFetch("/v7/finance/quote", { symbols: symbols.join(",") })
    return data?.quoteResponse?.result || []
  } catch (e) {
    console.error("[yahoo-finance] getQuote error:", (e as Error).message)
    crumbCache = null
    return []
  }
}

export async function getRecommendations(symbol: string): Promise<any[]> {
  const data = await yfFetch("/v6/finance/recommendationsbysymbol/" + symbol)
  return data?.finance?.result?.[0]?.recommendedSymbols || []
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
  const data = await yfFetch("/v2/finance/news", { s: symbol })
  return data?.data?.items?.slice(0, 10) || []
}

export async function getFinancials(symbol: string): Promise<any> {
  const data = await yfFetch("/v10/finance/quoteSummary/" + symbol, {
    modules: "financialData,earningsHistory,incomeStatementHistory,balanceSheetHistory,defaultKeyStatistics",
  })
  return data?.quoteSummary?.result?.[0] || {}
}
