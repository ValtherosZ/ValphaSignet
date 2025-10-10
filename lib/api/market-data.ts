// Market Data API Service
export interface StockQuote {
  symbol: string
  price: number
  change: number
  changePercent: number
  volume: number
  marketCap?: number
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

class MarketDataAPI {
  private baseUrl = "https://www.alphavantage.co/query"
  private apiKey = process.env.NEXT_PUBLIC_ALPHA_VANTAGE_API_KEY || "demo"
  private wsUrl = "wss://ws.finnhub.io"
  private finnhubKey = process.env.NEXT_PUBLIC_FINNHUB_API_KEY || "demo"

  async getQuote(symbol: string): Promise<StockQuote> {
    try {
      const response = await fetch(`${this.baseUrl}?function=GLOBAL_QUOTE&symbol=${symbol}&apikey=${this.apiKey}`)
      const data = await response.json()

      // Check for API errors or rate limiting
      if (data["Error Message"]) {
        console.warn(`API Error for ${symbol}:`, data["Error Message"])
        return this.getDemoQuote(symbol)
      }

      if (data["Note"]) {
        console.warn(`API Rate Limit for ${symbol}:`, data["Note"])
        return this.getDemoQuote(symbol)
      }

      // Check if Global Quote exists and has data
      const quote = data["Global Quote"]
      if (!quote || Object.keys(quote).length === 0) {
        console.warn(`No quote data found for ${symbol}, using demo data`)
        return this.getDemoQuote(symbol)
      }

      // Safely extract quote data with fallbacks
      const symbolValue = quote["01. symbol"] || symbol
      const priceValue = quote["05. price"]
      const changeValue = quote["09. change"]
      const changePercentValue = quote["10. change percent"]
      const volumeValue = quote["06. volume"]
      const highValue = quote["03. high"]
      const lowValue = quote["04. low"]
      const openValue = quote["02. open"]
      const previousCloseValue = quote["08. previous close"]

      // Validate required fields
      if (!priceValue || !changeValue || !changePercentValue) {
        console.warn(`Incomplete quote data for ${symbol}, using demo data`)
        return this.getDemoQuote(symbol)
      }

      return {
        symbol: symbolValue,
        price: Number.parseFloat(priceValue) || 0,
        change: Number.parseFloat(changeValue) || 0,
        changePercent: Number.parseFloat(changePercentValue.replace("%", "")) || 0,
        volume: Number.parseInt(volumeValue) || 0,
        high: Number.parseFloat(highValue) || 0,
        low: Number.parseFloat(lowValue) || 0,
        open: Number.parseFloat(openValue) || 0,
        previousClose: Number.parseFloat(previousCloseValue) || 0,
      }
    } catch (error) {
      console.error(`Error fetching quote for ${symbol}:`, error)
      return this.getDemoQuote(symbol)
    }
  }

  async getMultipleQuotes(symbols: string[]): Promise<StockQuote[]> {
    // Process quotes sequentially to avoid rate limiting
    const quotes: StockQuote[] = []

    for (const symbol of symbols) {
      try {
        const quote = await this.getQuote(symbol)
        quotes.push(quote)

        // Add small delay between requests to respect rate limits
        if (this.apiKey !== "demo") {
          await new Promise((resolve) => setTimeout(resolve, 200))
        }
      } catch (error) {
        console.error(`Failed to fetch quote for ${symbol}:`, error)
        quotes.push(this.getDemoQuote(symbol))
      }
    }

    return quotes
  }

  async getMarketIndices(): Promise<MarketIndex[]> {
    const indices = ["SPY", "QQQ", "DIA", "IWM"] // ETFs representing major indices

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

  private getDemoQuote(symbol: string): StockQuote {
    // Generate consistent demo data based on symbol
    const seed = symbol.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0)
    const random = ((seed * 9301 + 49297) % 233280) / 233280

    const basePrice = 50 + random * 150 // Price between $50-$200
    const changePercent = (random - 0.5) * 10 // Change between -5% to +5%
    const change = (basePrice * changePercent) / 100
    const volume = Math.floor(random * 1000000) + 100000

    return {
      symbol,
      price: Number.parseFloat(basePrice.toFixed(2)),
      change: Number.parseFloat(change.toFixed(2)),
      changePercent: Number.parseFloat(changePercent.toFixed(2)),
      volume,
      high: Number.parseFloat((basePrice + Math.abs(change) * 0.5).toFixed(2)),
      low: Number.parseFloat((basePrice - Math.abs(change) * 0.5).toFixed(2)),
      open: Number.parseFloat((basePrice - change * 0.3).toFixed(2)),
      previousClose: Number.parseFloat((basePrice - change).toFixed(2)),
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

  // WebSocket connection for real-time updates
  createWebSocketConnection(symbols: string[], onUpdate: (data: any) => void): WebSocket | null {
    try {
      const ws = new WebSocket(`${this.wsUrl}?token=${this.finnhubKey}`)

      // Queue for messages to send once connected
      const messageQueue: string[] = []
      let isConnected = false

      ws.onopen = () => {
        console.log("WebSocket connected")
        isConnected = true

        // Send queued messages
        while (messageQueue.length > 0) {
          const message = messageQueue.shift()
          if (message && ws.readyState === WebSocket.OPEN) {
            ws.send(message)
          }
        }

        // Subscribe to symbols
        symbols.forEach((symbol) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "subscribe", symbol }))
          }
        })
      }

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data)
          if (data.type === "trade") {
            onUpdate(data)
          }
        } catch (error) {
          console.error("Error parsing WebSocket message:", error)
        }
      }

      ws.onerror = (error) => {
        console.error("WebSocket error:", error)
        isConnected = false
      }

      ws.onclose = () => {
        console.log("WebSocket connection closed")
        isConnected = false
      }

      // Add method to safely send messages
      const originalSend = ws.send.bind(ws)
      ws.send = (data: string | ArrayBufferLike | Blob | ArrayBufferView) => {
        if (ws.readyState === WebSocket.OPEN) {
          originalSend(data)
        } else if (ws.readyState === WebSocket.CONNECTING) {
          // Queue message if still connecting
          messageQueue.push(data as string)
        } else {
          console.warn("WebSocket is not connected, message not sent:", data)
        }
      }

      return ws
    } catch (error) {
      console.error("Failed to create WebSocket connection:", error)
      return null
    }
  }
}

export const marketDataAPI = new MarketDataAPI()
