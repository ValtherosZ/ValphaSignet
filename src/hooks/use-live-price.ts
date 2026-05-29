import { useQuotes } from "@/lib/queries/portfolio"

export function useLivePrice(symbol: string): number | null {
  const symbols = [symbol].filter(Boolean)
  const { data } = useQuotes(symbols)
  return data?.[symbol]?.price ?? null
}

export function useLivePrices(symbols: string[]): Record<string, number> {
  const { data } = useQuotes(symbols.filter(Boolean))
  const result: Record<string, number> = {}
  if (data) {
    for (const [sym, q] of Object.entries(data)) {
      if ((q as any)?.price != null) result[sym] = (q as any).price
    }
  }
  return result
}
