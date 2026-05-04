import { useMemo, useEffect, useState, useRef } from "react"
import { useRealTimeUpdates } from "@/hooks/use-market-data"

export function useLivePrice(symbol: string): number | null {
  const symbols = useMemo(() => [symbol], [symbol])
  const { prices } = useRealTimeUpdates(symbols)
  return prices[symbol]?.price ?? null
}

export function useLivePrices(symbols: string[]): Record<string, number> {
  const key = symbols.join(",")
  const memoized = useMemo(() => symbols.filter(Boolean), [key])
  const { prices } = useRealTimeUpdates(memoized)
  const [restQuotes, setRestQuotes] = useState<Record<string, number>>({})
  const fetchedRef = useRef(false)

  const wsPrices: Record<string, number> = {}
  for (const sym of memoized) {
    if (prices[sym]?.price) {
      wsPrices[sym] = prices[sym].price
    }
  }

  const hasAllWS = memoized.length > 0 && memoized.every((s) => wsPrices[s])

  useEffect(() => {
    if (memoized.length === 0 || hasAllWS) {
      fetchedRef.current = false
      return
    }
    if (fetchedRef.current) return
    fetchedRef.current = true

    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/quotes?symbols=" + memoized.join(","))
        if (!res.ok) return
        const data = await res.json()
        const map: Record<string, number> = {}
        for (const [sym, quote] of Object.entries(data)) {
          if ((quote as any)?.price) map[sym] = (quote as any).price
        }
        if (Object.keys(map).length > 0) setRestQuotes(map)
      } catch {}
    }, 5000)

    return () => clearTimeout(timer)
  }, [key, hasAllWS, memoized])

  const result: Record<string, number> = {}
  for (const sym of memoized) {
    if (wsPrices[sym]) {
      result[sym] = wsPrices[sym]
    } else if (restQuotes[sym]) {
      result[sym] = restQuotes[sym]
    }
  }
  return result
}
