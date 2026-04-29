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
    const interval = setInterval(fetchIndices, 60000)
    return () => clearInterval(interval)
  }, [fetchIndices])

  return { indices, loading, error, refetch: fetchIndices }
}

export function useRealTimeUpdates(symbols: string[]) {
  const [updates, setUpdates] = useState<Record<string, any>>({})
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (unifiedMarketDataAPI.isFinnhubDemo) {
      setConnected(false)
      setError("No Finnhub API key - using demo data")
      return
    }

    let active = true
    const poll = async () => {
      if (!active) return
      try {
        const map = await unifiedMarketDataAPI.getQuotes(symbols)
        if (!active) return
        const newUpdates: Record<string, any> = {}
        map.forEach((quote, symbol) => {
          newUpdates[symbol] = {
            symbol,
            price: quote.price,
            timestamp: Date.now(),
          }
        })
        setUpdates((prev) => {
          const merged = { ...prev, ...newUpdates }
          return Object.keys(newUpdates).length > 0 ? merged : prev
        })
        setConnected(true)
        setError(null)
      } catch {
        setConnected(false)
        setError("Failed to fetch real-time data")
      }
    }

    poll()
    const interval = setInterval(poll, 30000)

    return () => {
      active = false
      clearInterval(interval)
    }
  }, [symbols.join(",")])

  return { updates, connected, error }
}

export function usePortfolioData() {
  const portfolioSymbols = ["AAPL", "GOOGL", "MSFT", "TSLA"]
  const { quotes, loading, error, isDemo } = useMultipleQuotes(portfolioSymbols)
  const { updates, connected } = useRealTimeUpdates(portfolioSymbols)

  const [holdings, setHoldings] = useState<PortfolioHolding[]>([])
  const [totalValue, setTotalValue] = useState(0)
  const [totalChange, setTotalChange] = useState(0)
  const [totalChangePercent, setTotalChangePercent] = useState(0)

  useEffect(() => {
    if (quotes.length > 0) {
      const updatedHoldings: PortfolioHolding[] = quotes.map((quote, index) => {
        const shares = [50, 25, 40, 15][index]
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

      setHoldings(updatedHoldings)

      const newTotalValue = updatedHoldings.reduce((sum, h) => sum + h.value, 0)
      const newTotalChange = updatedHoldings.reduce((sum, h) => sum + h.change * h.shares, 0)
      const newTotalChangePercent = newTotalValue > 0 ? (newTotalChange / (newTotalValue - newTotalChange)) * 100 : 0

      setTotalValue(newTotalValue)
      setTotalChange(newTotalChange)
      setTotalChangePercent(newTotalChangePercent)
    }
  }, [quotes, updates])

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
