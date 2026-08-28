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

export async function getNews(symbol: string): Promise<any[]> {
  try {
    const data = await yfFetch("/v2/finance/news", { s: symbol })
    return data?.data?.items?.slice(0, 10) || []
  } catch {
    return []
  }
}

/**
 * General market news (no symbol) via the search endpoint — the only Yahoo
 * surface that serves broad headlines. Every item carries a real article
 * thumbnail (`thumbnail.resolutions`), unlike Finnhub's Reuters feed which
 * only provides the source logo. Never throws; `[]` on any failure.
 */
export async function getMarketNews(limit = 15): Promise<any[]> {
  try {
    const data = await yfFetch("/v1/finance/search", {
      q: "stock market",
      newsCount: String(Math.min(Math.max(limit, 1), 20)),
      quotesCount: "0",
      enableFuzzyQuery: "false",
    })
    return data?.news ?? []
  } catch {
    return []
  }
}
