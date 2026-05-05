import { useMemo } from "react"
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

  const result: Record<string, number> = {}
  for (const sym of memoized) {
    if (prices[sym]?.price) {
      result[sym] = prices[sym].price
    }
  }
  return result
}
