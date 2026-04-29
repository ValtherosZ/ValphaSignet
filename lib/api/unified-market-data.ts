export interface StockQuote {
  symbol: string
  price: number
  change: number
  changePercent: number
  volume: number
  high: number
  low: number
  open: number
  previousClose: number
}

export interface MarketIndex {
  name: string
  symbol: string
  price: number
  change: number
  changePercent: number
}

export interface PortfolioHolding {
  symbol: string
  name: string
  shares: number
  price: number
  change: number
  changePercent: number
  value: number
}

export interface APIResponse<T> {
  data: T | null
  error: string | null
  isDemo: boolean
}

export class UnifiedMarketDataAPI {
  private finnhubKey = process.env.NEXT_PUBLIC_FINNHUB_API_KEY || "demo"
  get isFinnhubDemo() { return this.finnhubKey === "demo" }

  async getQuotes(symbols: string[]): Promise<Map<string, StockQuote>> {
    const map = new Map<string, StockQuote>()
    if (this.finnhubKey === "demo") return map
    try {
      const res = await fetch(`/api/quotes?symbols=${symbols.join(",")}`)
      if (!res.ok) return map
      const data: Record<string, any> = await res.json()
      for (const [symbol, q] of Object.entries(data)) {
        map.set(symbol, {
          symbol,
          price: q.price,
          change: q.change,
          changePercent: q.changePercent,
          volume: 0,
          high: q.high,
          low: q.low,
          open: q.open,
          previousClose: q.previousClose,
        })
      }
    } catch {}
    return map
  }

  async getQuoteWithStatus(symbol: string): Promise<APIResponse<StockQuote>> {
    const map = await this.getQuotes([symbol])
    const quote = map.get(symbol)
    if (quote) return { data: quote, error: null, isDemo: false }
    return { data: this.getDemoQuote(symbol), error: "Failed to fetch", isDemo: true }
  }

  async getMultipleQuotesWithStatus(symbols: string[]): Promise<APIResponse<StockQuote[]>> {
    const map = await this.getQuotes(symbols)
    if (map.size === symbols.length) {
      return { data: symbols.map((s) => map.get(s)!), error: null, isDemo: false }
    }
    const results = symbols.map((s) => map.get(s) || this.getDemoQuote(s))
    const missing = symbols.filter((s) => !map.has(s))
    return { data: results, error: missing.length > 0 ? `Demo fallback for: ${missing.join(", ")}` : null, isDemo: map.size < symbols.length }
  }

  async getQuote(symbol: string): Promise<StockQuote> {
    const r = await this.getQuoteWithStatus(symbol)
    return r.data || this.getDemoQuote(symbol)
  }

  async getMultipleQuotes(symbols: string[]): Promise<StockQuote[]> {
    const r = await this.getMultipleQuotesWithStatus(symbols)
    return r.data || symbols.map((s) => this.getDemoQuote(s))
  }

  async getMarketIndices(): Promise<MarketIndex[]> {
    const indices = ["SPY", "QQQ", "DIA", "IWM"]
    try {
      const quotes = await this.getMultipleQuotes(indices)
      return quotes.map((q, i) => ({
        name: this.getIndexName(indices[i]),
        symbol: q.symbol,
        price: q.price,
        change: q.change,
        changePercent: q.changePercent,
      }))
    } catch {
      return this.getDemoMarketIndices()
    }
  }

  private getIndexName(symbol: string): string {
    const names: Record<string, string> = { SPY: "S&P 500", QQQ: "NASDAQ", DIA: "Dow Jones", IWM: "Russell 2000" }
    return names[symbol] || symbol
  }

  getDemoQuote(symbol: string): StockQuote {
    const hash = symbol.split("").reduce((h, c) => ((h << 5) - h + c.charCodeAt(0)) & 0xffffffff, 0)
    const r = Math.abs(hash) / 0xffffffff
    const base = 50 + r * 150
    const vol = 0.02 + r * 0.08
    const pct = Math.sin(Date.now() / 100000 + r * 10) * vol * 100
    const chg = (base * pct) / 100
    return {
      symbol,
      price: parseFloat(base.toFixed(2)),
      change: parseFloat(chg.toFixed(2)),
      changePercent: parseFloat(pct.toFixed(2)),
      volume: Math.floor(100000 + r * 900000),
      high: parseFloat((base + Math.abs(chg) * 1.2).toFixed(2)),
      low: parseFloat((base - Math.abs(chg) * 1.2).toFixed(2)),
      open: parseFloat((base - chg * 0.3).toFixed(2)),
      previousClose: parseFloat((base - chg).toFixed(2)),
    }
  }

  private getDemoMarketIndices(): MarketIndex[] {
    return [
      { name: "S&P 500", symbol: "SPX", price: 4567.89, change: 23.45, changePercent: 0.52 },
      { name: "NASDAQ", symbol: "IXIC", price: 14234.56, change: -45.67, changePercent: -0.32 },
      { name: "Dow Jones", symbol: "DJI", price: 34567.12, change: 156.78, changePercent: 0.45 },
      { name: "Russell 2000", symbol: "RUT", price: 1987.65, change: -12.34, changePercent: -0.62 },
    ]
  }
}

export const unifiedMarketDataAPI = new UnifiedMarketDataAPI()
