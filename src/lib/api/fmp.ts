const FMP_BASE = "https://financialmodelingprep.com"

function getKey(): string {
  return (typeof process !== "undefined" && process.env?.FMP_API_KEY) || "demo"
}

async function fmpFetch(path: string, params: Record<string, string> = {}): Promise<any> {
  const url = new URL(`${FMP_BASE}${path}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const res = await fetch(url.toString(), {
    headers: {
      "User-Agent": "ValphaSignet/1.0",
      "apikey": getKey(),
    },
  })
  if (!res.ok) {
    const body = await res.text().catch(() => "")
    throw new Error(`FMP ${res.status}: ${body.slice(0, 200)}`)
  }
  return res.json()
}

export async function getEarningsCalendar(from: string, to: string): Promise<any[]> {
  const data = await fmpFetch("/stable/earning-calendar", { from, to })
  return Array.isArray(data) ? data : []
}

export async function getInsiderTrading(symbol: string, limit = "20"): Promise<any[]> {
  const data = await fmpFetch("/stable/insider-trading", { symbol, limit })
  return Array.isArray(data) ? data : []
}

export async function getDCF(symbol: string): Promise<any> {
  const data = await fmpFetch("/stable/discounted-cash-flow", { symbol })
  return Array.isArray(data) ? data[0] : data
}

export async function getFMPNews(symbol?: string, limit = "10"): Promise<any[]> {
  const params: Record<string, string> = { limit }
  if (symbol) params.symbol = symbol
  const data = await fmpFetch("/stable/stock-news", params)
  return Array.isArray(data) ? data : []
}

export async function getCompanyProfile(symbol: string): Promise<any> {
  const data = await fmpFetch("/stable/profile", { symbol })
  return Array.isArray(data) ? data[0] : data
}

export async function getCompanyRating(symbol: string): Promise<any> {
  const data = await fmpFetch("/stable/rating", { symbol })
  return Array.isArray(data) ? data[0] : data
}
