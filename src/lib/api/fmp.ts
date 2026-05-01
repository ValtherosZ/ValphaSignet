const FMP_BASE = "https://financialmodelingprep.com/api/v3"

function getKey(): string {
  return (typeof process !== "undefined" && process.env?.FMP_API_KEY) || "demo"
}

async function fmpFetch(path: string, params: Record<string, string> = {}): Promise<any> {
  const url = new URL(`${FMP_BASE}${path}`)
  url.searchParams.set("apikey", getKey())
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const res = await fetch(url.toString())
  if (!res.ok) throw new Error(`FMP ${res.status}`)
  return res.json()
}

export async function getEarningsCalendar(from: string, to: string): Promise<any[]> {
  return fmpFetch("/earning_calendar", { from, to })
}

export async function getInsiderTrading(symbol: string, limit = 20): Promise<any[]> {
  const data = await fmpFetch(`/insider-trading/${symbol}`, { limit: String(limit) })
  return Array.isArray(data) ? data.slice(0, limit) : []
}

export async function getDCF(symbol: string): Promise<any> {
  const data = await fmpFetch(`/discounted-cash-flow/${symbol}`)
  return Array.isArray(data) ? data[0] : data
}

export async function getFMPNews(symbol?: string, limit = 10): Promise<any[]> {
  const path = symbol ? `/stock_news` : `/stock_news`
  const params: Record<string, string> = { limit: String(limit) }
  if (symbol) params.tickers = symbol
  return fmpFetch(path, params)
}

export async function getTechnicalIndicators(symbol: string, type = "rsi", period = "14"): Promise<any[]> {
  return fmpFetch(`/technical_indicator/daily/${symbol}`, { type, period })
}

export async function getCompanyProfile(symbol: string): Promise<any> {
  const data = await fmpFetch(`/profile/${symbol}`)
  return Array.isArray(data) ? data[0] : data
}

export async function getCompanyRating(symbol: string): Promise<any> {
  const data = await fmpFetch(`/rating/${symbol}`)
  return Array.isArray(data) ? data[0] : data
}
