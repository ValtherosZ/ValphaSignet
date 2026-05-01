import { useState, useEffect, useCallback, useRef } from "react"
import {
  unifiedMarketDataAPI,
  type StockQuote,
  type MarketIndex,
  type PortfolioHolding,
} from "@/lib/api/unified-market-data"
import { finnhubWS } from "@/lib/api/finnhub-ws"

const WS_FALLBACK_DELAY = 10_000
const POLL_INTERVAL = 60_000

export function useStockQuote(symbol: string) {
  const [quote, setQuote] = useState<StockQuote | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchQuote = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const data = await unifiedMarketDataAPI.getQuote(symbol)
      setQuote(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch quote")
    } finally {
      setLoading(false)
    }
  }, [symbol])

  useEffect(() => {
    fetchQuote()
    const interval = setInterval(fetchQuote, POLL_INTERVAL)
    return () => clearInterval(interval)
  }, [fetchQuote])

  return { quote, loading, error, refetch: fetchQuote }
}

export function useMultipleQuotes(symbols: string[]) {
  const [quotes, setQuotes] = useState<StockQuote[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isDemo, setIsDemo] = useState(false)

  const symbolsRef = useRef<string[]>([])
  const symbolsString = symbols.join(",")

  const fetchQuotes = useCallback(async (symbolsToFetch: string[]) => {
    if (symbolsToFetch.length === 0) return

    try {
      setLoading(true)
      const result = await unifiedMarketDataAPI.getMultipleQuotesWithStatus(symbolsToFetch)
      if (result.data) {
        setQuotes(result.data)
      }
      setError(result.isDemo ? result.error : null)
      setIsDemo(result.isDemo)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch quotes")
      const demoQuotes = symbolsToFetch.map((symbol) => unifiedMarketDataAPI.getDemoQuote(symbol))
      setQuotes(demoQuotes)
      setIsDemo(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const newSymbols = symbolsString.split(",").filter((s) => s.length > 0)
    const currentSymbols = symbolsRef.current.join(",")

    if (newSymbols.length > 0 && symbolsString !== currentSymbols) {
      symbolsRef.current = newSymbols
      fetchQuotes(newSymbols)

      const interval = setInterval(() => fetchQuotes(newSymbols), POLL_INTERVAL)
      return () => clearInterval(interval)
    }
  }, [symbolsString, fetchQuotes])

  const refetch = useCallback(() => {
    if (symbolsRef.current.length > 0) {
      fetchQuotes(symbolsRef.current)
    }
  }, [fetchQuotes])

  return { quotes, loading, error, isDemo, refetch }
}

export function useMarketIndices() {
  const [indices, setIndices] = useState<MarketIndex[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchIndices = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const data = await unifiedMarketDataAPI.getMarketIndices()
      setIndices(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch market indices")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchIndices()
    const interval = setInterval(fetchIndices, POLL_INTERVAL)
    return () => clearInterval(interval)
  }, [fetchIndices])

  return { indices, loading, error, refetch: fetchIndices }
}

export function useRealTimeUpdates(symbols: string[]) {
  const [prices, setPrices] = useState<Record<string, { price: number; timestamp: number }>>({})
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fallbackIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const symbolsKey = symbols.join(",")
  const wsStartedRef = useRef(false)
  const connectedRef = useRef(false)

  useEffect(() => {
    const key = import.meta.env.VITE_FINNHUB_API_KEY || ""
    if (!key || key === "demo") {
      setError("No Finnhub API key - using demo data")
      return
    }

    if (!wsStartedRef.current) {
      wsStartedRef.current = true
      finnhubWS.connect(key)
    }

    const currentSymbols = symbolsKey.split(",").filter(Boolean)
    currentSymbols.forEach((s) => finnhubWS.subscribe(s))

    const unsubTrade = finnhubWS.onTrade((trade) => {
      setPrices((prev) => ({
        ...prev,
        [trade.symbol]: { price: trade.price, timestamp: trade.timestamp },
      }))
      setError(null)
    })

    const unsubStatus = finnhubWS.onStatusChange((status) => {
      const isConnected = status === "connected"
      connectedRef.current = isConnected
      setConnected(isConnected)
      setError(isConnected ? null : status === "reconnecting" ? "Reconnecting..." : null)
    })

    fallbackTimerRef.current = setTimeout(() => {
      if (connectedRef.current) return
      const poll = async () => {
        try {
          const map = await unifiedMarketDataAPI.getQuotes(currentSymbols)
          const updates: Record<string, { price: number; timestamp: number }> = {}
          map.forEach((q, s) => {
            updates[s] = { price: q.price, timestamp: Date.now() }
          })
          if (Object.keys(updates).length > 0) {
            setPrices((prev) => ({ ...prev, ...updates }))
            setError(null)
          }
        } catch {}
      }
      poll()
      fallbackIntervalRef.current = setInterval(poll, POLL_INTERVAL)
    }, WS_FALLBACK_DELAY)

    return () => {
      currentSymbols.forEach((s) => finnhubWS.unsubscribe(s))
      unsubTrade()
      unsubStatus()
      if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current)
      if (fallbackIntervalRef.current) clearInterval(fallbackIntervalRef.current)
    }
  }, [symbolsKey])

  return { prices, connected, error }
}

export function usePortfolioData() {
  const [positions, setPositions] = useState<{ symbol: string; quantity: number }[]>([])
  const portfolioSymbols = positions.length > 0 ? positions.map((p) => p.symbol) : []
  const { quotes, loading, error, isDemo } = useMultipleQuotes(portfolioSymbols)
  const { prices, connected } = useRealTimeUpdates(portfolioSymbols)

  const [holdings, setHoldings] = useState<PortfolioHolding[]>([])
  const [totalValue, setTotalValue] = useState(0)
  const [totalChange, setTotalChange] = useState(0)
  const [totalChangePercent, setTotalChangePercent] = useState(0)

  useEffect(() => {
    fetch("/api/assets")
      .then((r) => r.json())
      .then((data) => {
        setPositions((data.positions || []).map((p: any) => ({ symbol: p.symbol, quantity: p.quantity })))
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (quotes.length === 0 || positions.length === 0) return
    const updatedHoldings: PortfolioHolding[] = quotes.map((quote) => {
      const pos = positions.find((p) => p.symbol === quote.symbol)
      const shares = pos?.quantity ?? 0
      const realTimePrice = prices[quote.symbol]?.price
      const currentPrice = realTimePrice || quote.price

      return {
        symbol: quote.symbol,
        name: getCompanyName(quote.symbol),
        shares,
        price: currentPrice,
        change: quote.change,
        changePercent: quote.changePercent,
        value: shares * currentPrice,
      }
    })

    setHoldings(updatedHoldings)

    const newTotalValue = updatedHoldings.reduce((sum, h) => sum + h.value, 0)
    const newTotalChange = updatedHoldings.reduce((sum, h) => sum + h.change * h.shares, 0)
    const newTotalChangePercent = newTotalValue > 0 ? (newTotalChange / (newTotalValue - newTotalChange)) * 100 : 0

    setTotalValue(newTotalValue)
    setTotalChange(newTotalChange)
    setTotalChangePercent(newTotalChangePercent)
  }, [quotes, prices, positions])

  return {
    holdings,
    totalValue,
    totalChange,
    totalChangePercent,
    loading,
    error,
    connected,
    isDemo,
  }
}

function getCompanyName(symbol: string): string {
  const names: Record<string, string> = {
    AAPL: "Apple Inc.",
    GOOGL: "Alphabet Inc.",
    MSFT: "Microsoft Corp.",
    TSLA: "Tesla Inc.",
  }
  return names[symbol] || symbol
}
