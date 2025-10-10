"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import {
  unifiedMarketDataAPI,
  type StockQuote,
  type MarketIndex,
  type PortfolioHolding,
} from "@/lib/api/unified-market-data"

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

    // Set up periodic updates every 30 seconds
    const interval = setInterval(fetchQuote, 30000)
    return () => clearInterval(interval)
  }, [fetchQuote])

  return { quote, loading, error, refetch: fetchQuote }
}

export function useMultipleQuotes(symbols: string[]) {
  const [quotes, setQuotes] = useState<StockQuote[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isDemo, setIsDemo] = useState(false)

  // Use ref to store symbols to prevent dependency changes
  const symbolsRef = useRef<string[]>([])
  const symbolsString = symbols.join(",")

  const fetchQuotes = useCallback(async (symbolsToFetch: string[]) => {
    if (symbolsToFetch.length === 0) return

    try {
      setLoading(true)
      setError(null)

      const result = await unifiedMarketDataAPI.getMultipleQuotesWithStatus(symbolsToFetch)

      if (result.data) {
        setQuotes(result.data)
      }

      setError(result.error)
      setIsDemo(result.isDemo)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch quotes")
      // Fallback to demo data
      const demoQuotes = symbolsToFetch.map((symbol) => unifiedMarketDataAPI.getDemoQuote(symbol))
      setQuotes(demoQuotes)
      setIsDemo(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // Only update if symbols actually changed
    const newSymbols = symbolsString.split(",").filter((s) => s.length > 0)
    const currentSymbols = symbolsRef.current.join(",")

    if (newSymbols.length > 0 && symbolsString !== currentSymbols) {
      symbolsRef.current = newSymbols
      fetchQuotes(newSymbols)

      // Set up periodic updates every 60 seconds to respect rate limits
      const interval = setInterval(() => fetchQuotes(newSymbols), 60000)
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

    // Set up periodic updates every 60 seconds for indices
    const interval = setInterval(fetchIndices, 60000)
    return () => clearInterval(interval)
  }, [fetchIndices])

  return { indices, loading, error, refetch: fetchIndices }
}

export function useRealTimeUpdates(symbols: string[]) {
  const [updates, setUpdates] = useState<Record<string, any>>({})
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [connectionAttempts, setConnectionAttempts] = useState(0)

  // Use ref to prevent dependency changes
  const symbolsRef = useRef<string[]>([])
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null)
  const symbolsString = symbols.join(",")
  const maxReconnectAttempts = 3

  const cleanup = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current)
      reconnectTimeoutRef.current = null
    }

    if (wsRef.current) {
      // Don't try to send unsubscribe messages if connection failed
      if (wsRef.current.readyState === WebSocket.OPEN) {
        symbolsRef.current.forEach((symbol) => {
          try {
            wsRef.current?.send(JSON.stringify({ type: "unsubscribe", symbol }))
          } catch (error) {
            // Ignore errors during cleanup
            console.warn("Failed to unsubscribe from symbol during cleanup:", symbol)
          }
        })
      }

      // Close connection
      try {
        wsRef.current.close(1000, "Component unmounting")
      } catch (error) {
        // Ignore errors during cleanup
        console.warn("Error closing WebSocket during cleanup:", error)
      }
    }
    wsRef.current = null
  }, [])

  const connect = useCallback(
    (symbolsToConnect: string[]) => {
      if (symbolsToConnect.length === 0) return

      // Don't attempt connection if we've exceeded max attempts
      if (connectionAttempts >= maxReconnectAttempts) {
        console.log("Max WebSocket reconnection attempts reached, staying in demo mode")
        setError("WebSocket connection failed after multiple attempts")
        setConnected(false)
        return
      }

      cleanup()

      try {
        setError(null)

        const handleUpdate = (data: any) => {
          if (data.data && Array.isArray(data.data)) {
            data.data.forEach((trade: any) => {
              if (trade.s && trade.p) {
                setUpdates((prev) => ({
                  ...prev,
                  [trade.s]: {
                    symbol: trade.s,
                    price: trade.p,
                    timestamp: trade.t,
                    volume: trade.v,
                  },
                }))
              }
            })
          }
        }

        const ws = unifiedMarketDataAPI.createWebSocketConnection(symbolsToConnect, handleUpdate)

        if (!ws) {
          console.log("WebSocket connection not created (likely no API key), using demo mode")
          setConnected(false)
          setError("WebSocket not available - using demo data")
          return
        }

        wsRef.current = ws

        ws.onopen = () => {
          console.log("WebSocket opened successfully")
          setConnected(true)
          setError(null)
          setConnectionAttempts(0) // Reset attempts on successful connection
        }

        ws.onclose = (event) => {
          console.log("WebSocket closed:", event.code, event.reason)
          setConnected(false)

          // Only attempt to reconnect for unexpected closures and if under max attempts
          if (event.code !== 1000 && event.code !== 1001 && connectionAttempts < maxReconnectAttempts) {
            const delay = Math.min(5000 * Math.pow(2, connectionAttempts), 30000) // Exponential backoff
            console.log(
              `Attempting to reconnect in ${delay}ms (attempt ${connectionAttempts + 1}/${maxReconnectAttempts})`,
            )

            reconnectTimeoutRef.current = setTimeout(() => {
              setConnectionAttempts((prev) => prev + 1)
              connect(symbolsToConnect)
            }, delay)
          } else if (connectionAttempts >= maxReconnectAttempts) {
            setError("WebSocket connection failed after multiple attempts")
          }
        }

        ws.onerror = (error) => {
          console.error("WebSocket error occurred")
          setConnected(false)
          setError("WebSocket connection error - using demo data")
        }
      } catch (error) {
        console.error("Failed to establish WebSocket connection:", error)
        setError("Failed to connect to real-time data")
        setConnected(false)
      }
    },
    [cleanup, connectionAttempts, maxReconnectAttempts],
  )

  useEffect(() => {
    // Only connect if symbols actually changed
    const newSymbols = symbolsString.split(",").filter((s) => s.length > 0)
    const currentSymbols = symbolsRef.current.join(",")

    if (newSymbols.length > 0 && symbolsString !== currentSymbols) {
      symbolsRef.current = newSymbols
      setConnectionAttempts(0) // Reset attempts for new symbols
      connect(newSymbols)
    }

    return cleanup
  }, [symbolsString, connect, cleanup])

  return { updates, connected, error }
}

export function usePortfolioData() {
  const portfolioSymbols = ["AAPL", "GOOGL", "MSFT", "TSLA"]
  const { quotes, loading, error, isDemo } = useMultipleQuotes(portfolioSymbols)
  const { updates, connected } = useRealTimeUpdates(portfolioSymbols)

  // Memoize portfolio holdings to prevent unnecessary recalculations
  const portfolioHoldings = useState<PortfolioHolding[]>(() => [])[0]
  const [totalValue, setTotalValue] = useState(0)
  const [totalChange, setTotalChange] = useState(0)
  const [totalChangePercent, setTotalChangePercent] = useState(0)

  useEffect(() => {
    if (quotes.length > 0) {
      const holdings: PortfolioHolding[] = quotes.map((quote, index) => {
        const shares = [50, 25, 40, 15][index] // Mock share counts
        const realTimeUpdate = updates[quote.symbol]
        const currentPrice = realTimeUpdate?.price || quote.price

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

      // Update portfolio holdings
      portfolioHoldings.splice(0, portfolioHoldings.length, ...holdings)

      // Calculate totals
      const newTotalValue = holdings.reduce((sum, holding) => sum + holding.value, 0)
      const newTotalChange = holdings.reduce((sum, holding) => sum + holding.change * holding.shares, 0)
      const newTotalChangePercent = newTotalValue > 0 ? (newTotalChange / (newTotalValue - newTotalChange)) * 100 : 0

      setTotalValue(newTotalValue)
      setTotalChange(newTotalChange)
      setTotalChangePercent(newTotalChangePercent)
    }
  }, [quotes, updates, portfolioHoldings])

  return {
    holdings: portfolioHoldings,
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
