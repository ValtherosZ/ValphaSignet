// Typed client + DTO types for the ValphaSignet Go gateway-service.
// The gateway proxies Finnhub REST, the WebSocket trade stream, and the HTMX
// portfolio-stats fragment. These types mirror the Go structs in
// go-services/gateway-service/internal/domain/types.go (no `any`).

const BASE = import.meta.env.VITE_GO_API_URL as string | undefined

export function isGoApiEnabled(): boolean {
  return Boolean(BASE)
}

export function goApiBaseUrl(): string | undefined {
  return BASE
}

export function wsUrl(): string | undefined {
  if (!BASE) return undefined
  return BASE.replace(/^http/, "ws") + "/ws"
}

// --- DTOs (1:1 with Go domain types) ---

export interface GoQuote {
  symbol: string
  current: number
  change: number
  percent_change: number
  high: number
  low: number
  open: number
  prev_close: number
  time: number
}

export interface GoCandleSeries {
  symbol: string
  resolution: string
  time: number[]
  open: number[]
  high: number[]
  low: number[]
  close: number[]
  volume: number[]
}

export interface GoFundamentals {
  symbol: string
  roe: number
  gross_margin: number
  net_margin: number
  pe: number
  eps: number
  market_cap: number
  dividend_yield: number
  beta: number
}

export interface GoNewsItem {
  category: string
  datetime: string // RFC3339
  headline: string
  source: string
  summary: string
  url: string
  image: string
  related: string
}

export interface GoTrade {
  s: string
  p: number
  t: number
  v: number
}

export interface GoTradeMessage {
  type: "trade"
  symbol: string
  data: GoTrade[]
}

// --- REST helpers ---

async function getJSON<T>(path: string): Promise<T> {
  if (!BASE) throw new Error("VITE_GO_API_URL is not set")
  const res = await fetch(`${BASE}${path}`, { headers: { "Content-Type": "application/json" } })
  if (!res.ok) throw new Error(`gateway ${path} -> ${res.status}`)
  return (await res.json()) as T
}

export const goApi = {
  quote: (symbol: string) => getJSON<GoQuote>(`/api/quote?symbol=${encodeURIComponent(symbol)}`),
  candle: (symbol: string, opts?: { resolution?: string; days?: number; from?: number; to?: number }) => {
    const p = new URLSearchParams({ symbol })
    if (opts?.resolution) p.set("resolution", opts.resolution)
    if (opts?.days) p.set("days", String(opts.days))
    if (opts?.from) p.set("from", String(opts.from))
    if (opts?.to) p.set("to", String(opts.to))
    return getJSON<GoCandleSeries>(`/api/candle?${p.toString()}`)
  },
  metric: (symbol: string) => getJSON<GoFundamentals>(`/api/metric?symbol=${encodeURIComponent(symbol)}`),
  news: (symbol?: string, limit = 20) => {
    const p = new URLSearchParams({ limit: String(limit) })
    if (symbol) p.set("symbol", symbol)
    return getJSON<GoNewsItem[]>(`/api/news?${p.toString()}`)
  },
}
