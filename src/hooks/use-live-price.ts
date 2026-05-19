import { useMemo, useState, useEffect, useRef } from "react"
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
  const [fallbackPrices, setFallbackPrices] = useState<Record<string, number>>({})
  const fetchedRef = useRef(false)

  useEffect(() => {
    if (memoized.length === 0 || fetchedRef.current) return
    fetchedRef.current = true
    fetch(`/api/quotes?symbols=${memoized.join(",")}`)
      .then((r) => r.json())
      .then((data) => {
        const fp: Record<string, number> = {}
        for (const s of memoized) {
          if (data[s]?.price) fp[s] = data[s].price
        }
        if (Object.keys(fp).length > 0) setFallbackPrices(fp)
      })
      .catch(() => {})
  }, [memoized])

  useEffect(() => {
    fetchedRef.current = false
  }, [key])

  const result: Record<string, number> = {}
  for (const sym of memoized) {
    if (prices[sym]?.price) {
      result[sym] = prices[sym].price
    } else if (fallbackPrices[sym]) {
      result[sym] = fallbackPrices[sym]
    }
  }
  return result
}
