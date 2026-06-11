import { useState, useEffect, useCallback, useRef } from "react"
import {
  unifiedMarketDataAPI,
  type StockQuote,
  type MarketIndex,
  type PortfolioHolding,
} from "@/lib/api/unified-market-data"

import { quoteRefetchMs } from "@/lib/market-hours"

// Adaptive poller: reschedules at the market-aware interval, skips work while the
// tab is hidden, and fires once immediately when the tab becomes visible again.
// Replaces fixed setInterval so off-hours / background tabs stop hammering APIs.
function startPolling(fn: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>
  const tick = () => {
    if (typeof document === "undefined" || !document.hidden) fn()
    timer = setTimeout(tick, quoteRefetchMs())
  }
  timer = setTimeout(tick, quoteRefetchMs())
  const onVisible = () => { if (!document.hidden) fn() }
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible)
  return () => {
    clearTimeout(timer)
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible)
  }
}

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
    return startPolling(fetchQuote)
  }, [fetchQuote])

  return { quote, loading, error, refetch: fetchQuote }
}

export function useMultipleQuotes(symbols: string[]) {
  const [quotes, setQuotes] = useState<StockQuote[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isDemo, setIsDemo] = useState(false)
  const hasFetched = useRef(false)

  const symbolsRef = useRef<string[]>([])
  const symbolsString = symbols.join(",")

  const fetchQuotes = useCallback(async (symbolsToFetch: string[]) => {
    if (symbolsToFetch.length === 0) return

    try {
      if (!hasFetched.current) setLoading(true)
      const result = await unifiedMarketDataAPI.getMultipleQuotesWithStatus(symbolsToFetch)
      if (result.data) {
        setQuotes(result.data)
      }
      if (result.isDemo) {
        setIsDemo(true)
        setError(null)
      } else {
        setIsDemo(false)
        setError(null)
      }
      hasFetched.current = true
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

      return startPolling(() => fetchQuotes(newSymbols))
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
    return startPolling(fetchIndices)
  }, [fetchIndices])

  return { indices, loading, error, refetch: fetchIndices }
}

export function useRealTimeUpdates(symbols: string[]) {
  const [prices, setPrices] = useState<Record<string, { price: number; timestamp: number }>>({})
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const symbolsKey = symbols.join(",")

  useEffect(() => {
    const currentSymbols = symbolsKey.split(",").filter(Boolean)
    if (currentSymbols.length === 0) return

    let cancelled = false

    const poll = async () => {
      try {
        const map = await unifiedMarketDataAPI.getQuotes(currentSymbols)
        if (cancelled) return
        const updates: Record<string, { price: number; timestamp: number }> = {}
        map.forEach((q, s) => {
          updates[s] = { price: q.price, timestamp: Date.now() }
        })
        if (Object.keys(updates).length > 0) {
          setPrices((prev) => ({ ...prev, ...updates }))
          setConnected(true)
          setError(null)
        }
      } catch {
        if (!cancelled) setError("Failed to fetch prices")
      }
    }

    poll()
    const stop = startPolling(poll)
    return () => { cancelled = true; stop() }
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
