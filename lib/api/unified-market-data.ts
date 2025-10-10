// Unified Market Data Service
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
  private baseUrl = "https://www.alphavantage.co/query"
  private apiKey = process.env.NEXT_PUBLIC_ALPHA_VANTAGE_API_KEY || "demo"
  private wsUrl = "wss://ws.finnhub.io"
  private finnhubKey = process.env.NEXT_PUBLIC_FINNHUB_API_KEY || "demo"
  private requestCount = 0
  private lastRequestTime = 0
  private readonly RATE_LIMIT_DELAY = 12000 // 12 seconds between requests for free tier

  private async makeRequest(url: string): Promise<any> {
    // Rate limiting for free tier (5 requests per minute)
    if (this.apiKey !== "demo") {
      const now = Date.now()
      if (now - this.lastRequestTime < this.RATE_LIMIT_DELAY) {
        const waitTime = this.RATE_LIMIT_DELAY - (now - this.lastRequestTime)
        console.log(`Rate limiting: waiting ${waitTime}ms`)
        await new Promise((resolve) => setTimeout(resolve, waitTime))
      }
      this.lastRequestTime = Date.now()
    }

    const response = await fetch(url)
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`)
    }

    return response.json()
  }

  async getQuoteWithStatus(symbol: string): Promise<APIResponse<StockQuote>> {
    try {
      if (this.apiKey === "demo") {
        return {
          data: this.getDemoQuote(symbol),
          error: null,
          isDemo: true,
        }
      }

      const url = `${this.baseUrl}?function=GLOBAL_QUOTE&symbol=${symbol}&apikey=${this.apiKey}`
      const data = await this.makeRequest(url)

      // Handle various API response scenarios
      if (data["Error Message"]) {
        return {
          data: this.getDemoQuote(symbol),
          error: `API Error: ${data["Error Message"]}`,
          isDemo: true,
        }
      }

      if (data["Note"]) {
        return {
          data: this.getDemoQuote(symbol),
          error: "API rate limit exceeded, using demo data",
          isDemo: true,
        }
      }

      const quote = data["Global Quote"]
      if (!quote || Object.keys(quote).length === 0) {
        return {
          data: this.getDemoQuote(symbol),
          error: `No data available for symbol ${symbol}`,
          isDemo: true,
        }
      }

      // Parse the quote data safely
      const parsedQuote = this.parseQuoteData(quote, symbol)
      return {
        data: parsedQuote,
        error: null,
        isDemo: false,
      }
    } catch (error) {
      console.error(`Error fetching quote for ${symbol}:`, error)
      return {
        data: this.getDemoQuote(symbol),
        error: error instanceof Error ? error.message : "Unknown error occurred",
        isDemo: true,
      }
    }
  }

  private parseQuoteData(quote: any, symbol: string): StockQuote {
    const safeParseFloat = (value: string | undefined, fallback = 0): number => {
      if (!value) return fallback
      const parsed = Number.parseFloat(value.replace(/[%$,]/g, ""))
      return isNaN(parsed) ? fallback : parsed
    }

    const safeParseInt = (value: string | undefined, fallback = 0): number => {
      if (!value) return fallback
      const parsed = Number.parseInt(value.replace(/[,$]/g, ""))
      return isNaN(parsed) ? fallback : parsed
    }

    return {
      symbol: quote["01. symbol"] || symbol,
      price: safeParseFloat(quote["05. price"]),
      change: safeParseFloat(quote["09. change"]),
      changePercent: safeParseFloat(quote["10. change percent"]),
      volume: safeParseInt(quote["06. volume"]),
      high: safeParseFloat(quote["03. high"]),
      low: safeParseFloat(quote["04. low"]),
      open: safeParseFloat(quote["02. open"]),
      previousClose: safeParseFloat(quote["08. previous close"]),
    }
  }

  getDemoQuote(symbol: string): StockQuote {
    // Create deterministic demo data based on symbol
    const symbolHash = symbol.split("").reduce((hash, char) => {
      return ((hash << 5) - hash + char.charCodeAt(0)) & 0xffffffff
    }, 0)

    const random = Math.abs(symbolHash) / 0xffffffff
    const basePrice = 50 + random * 150
    const volatility = 0.02 + random * 0.08 // 2-10% volatility
    const changePercent = Math.sin(Date.now() / 100000 + random * 10) * volatility * 100
    const change = (basePrice * changePercent) / 100

    return {
      symbol,
      price: Number.parseFloat(basePrice.toFixed(2)),
      change: Number.parseFloat(change.toFixed(2)),
      changePercent: Number.parseFloat(changePercent.toFixed(2)),
      volume: Math.floor(100000 + random * 900000),
      high: Number.parseFloat((basePrice + Math.abs(change) * 1.2).toFixed(2)),
      low: Number.parseFloat((basePrice - Math.abs(change) * 1.2).toFixed(2)),
      open: Number.parseFloat((basePrice - change * 0.3).toFixed(2)),
      previousClose: Number.parseFloat((basePrice - change).toFixed(2)),
    }
  }

  // Get multiple quotes with individual error handling
  async getMultipleQuotesWithStatus(symbols: string[]): Promise<APIResponse<StockQuote[]>> {
    const results: StockQuote[] = []
    const errors: string[] = []
    let demoCount = 0

    for (const symbol of symbols) {
      const result = await this.getQuoteWithStatus(symbol)
      if (result.data) {
        results.push(result.data)
      }
      if (result.error) {
        errors.push(`${symbol}: ${result.error}`)
      }
      if (result.isDemo) {
        demoCount++
      }
    }

    return {
      data: results,
      error: errors.length > 0 ? errors.join("; ") : null,
      isDemo: demoCount === symbols.length,
    }
  }

  // Convenience methods for backward compatibility
  async getQuote(symbol: string): Promise<StockQuote> {
    const result = await this.getQuoteWithStatus(symbol)
    return result.data || this.getDemoQuote(symbol)
  }

  async getMultipleQuotes(symbols: string[]): Promise<StockQuote[]> {
    const result = await this.getMultipleQuotesWithStatus(symbols)
    return result.data || symbols.map((symbol) => this.getDemoQuote(symbol))
  }

  async getMarketIndices(): Promise<MarketIndex[]> {
    const indices = ["SPY", "QQQ", "DIA", "IWM"]

    try {
      const quotes = await this.getMultipleQuotes(indices)
      return quotes.map((quote, index) => ({
        name: this.getIndexName(indices[index]),
        symbol: quote.symbol,
        price: quote.price,
        change: quote.change,
        changePercent: quote.changePercent,
      }))
    } catch (error) {
      console.error("Error fetching market indices:", error)
      return this.getDemoMarketIndices()
    }
  }

  private getIndexName(symbol: string): string {
    const names: Record<string, string> = {
      SPY: "S&P 500",
      QQQ: "NASDAQ",
      DIA: "Dow Jones",
      IWM: "Russell 2000",
    }
    return names[symbol] || symbol
  }

  private getDemoMarketIndices(): MarketIndex[] {
    return [
      { name: "S&P 500", symbol: "SPX", price: 4567.89, change: 23.45, changePercent: 0.52 },
      { name: "NASDAQ", symbol: "IXIC", price: 14234.56, change: -45.67, changePercent: -0.32 },
      { name: "Dow Jones", symbol: "DJI", price: 34567.12, change: 156.78, changePercent: 0.45 },
      { name: "Russell 2000", symbol: "RUT", price: 1987.65, change: -12.34, changePercent: -0.62 },
    ]
  }

  // Enhanced WebSocket connection with better error handling
  createWebSocketConnection(symbols: string[], onUpdate: (data: any) => void): WebSocket | null {
    // Skip WebSocket connection if no valid API key or in demo mode
    if (this.finnhubKey === "demo" || !this.finnhubKey) {
      console.log("WebSocket connection skipped: No valid Finnhub API key")
      return null
    }

    try {
      const wsUrl = `${this.wsUrl}?token=${this.finnhubKey}`
      console.log("Attempting WebSocket connection to:", wsUrl)

      const ws = new WebSocket(wsUrl)

      // Queue for messages to send once connected
      const messageQueue: string[] = []
      let isConnected = false
      let connectionAttempted = false

      // Set connection timeout
      const connectionTimeout = setTimeout(() => {
        if (!isConnected && !connectionAttempted) {
          console.warn("WebSocket connection timeout")
          ws.close()
        }
      }, 10000) // 10 second timeout

      ws.onopen = () => {
        console.log("WebSocket connected successfully")
        isConnected = true
        connectionAttempted = true
        clearTimeout(connectionTimeout)

        // Send queued messages
        while (messageQueue.length > 0) {
          const message = messageQueue.shift()
          if (message && ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(message)
            } catch (error) {
              console.error("Error sending queued message:", error)
            }
          }
        }

        // Subscribe to symbols
        symbols.forEach((symbol) => {
          if (ws.readyState === WebSocket.OPEN) {
            try {
              const subscribeMessage = JSON.stringify({ type: "subscribe", symbol })
              ws.send(subscribeMessage)
              console.log(`Subscribed to ${symbol}`)
            } catch (error) {
              console.error(`Error subscribing to ${symbol}:`, error)
            }
          }
        })
      }

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data)
          if (data.type === "trade" && data.data) {
            onUpdate(data)
          } else if (data.type === "ping") {
            // Respond to ping with pong
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "pong" }))
            }
          }
        } catch (error) {
          console.error("Error parsing WebSocket message:", error)
        }
      }

      ws.onerror = (error) => {
        connectionAttempted = true
        clearTimeout(connectionTimeout)
        console.error("WebSocket connection error:", {
          readyState: ws.readyState,
          url: wsUrl,
          error: error,
        })

        // Don't throw error, just log it
        isConnected = false
      }

      ws.onclose = (event) => {
        connectionAttempted = true
        clearTimeout(connectionTimeout)
        isConnected = false

        console.log("WebSocket connection closed:", {
          code: event.code,
          reason: event.reason,
          wasClean: event.wasClean,
        })
      }

      // Enhanced send method with error handling
      const originalSend = ws.send.bind(ws)
      ws.send = (data: string | ArrayBufferLike | Blob | ArrayBufferView) => {
        try {
          if (ws.readyState === WebSocket.OPEN) {
            originalSend(data)
          } else if (ws.readyState === WebSocket.CONNECTING) {
            // Queue message if still connecting
            messageQueue.push(data as string)
          } else {
            console.warn("WebSocket is not connected, message not sent:", data)
          }
        } catch (error) {
          console.error("Error sending WebSocket message:", error)
        }
      }

      return ws
    } catch (error) {
      console.error("Failed to create WebSocket connection:", error)
      return null
    }
  }
}

export const unifiedMarketDataAPI = new UnifiedMarketDataAPI()
