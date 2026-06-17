import { useQuery } from "@tanstack/react-query"
import { queryKeys } from "@/lib/queries/keys"
import { goFetch, isGoApiEnabled } from "@/lib/go-api"

// Mirrors the Go struct domain.RSIResponse (internal/domain/rsi.go).
export interface RsiPoint {
  date: string
  close: number
  rsi: number
}

export interface RsiResponse {
  symbol: string
  period: number
  value: number
  signal: "overbought" | "oversold" | "neutral"
  updated_at: string
  series: RsiPoint[]
}

/**
 * Fetches RSI for a symbol from the Go microservice.
 * Disabled when VITE_GO_API_URL is unset, so the card degrades gracefully.
 */
export function useRsi(symbol: string, period = 14) {
  return useQuery({
    queryKey: queryKeys.indicators.rsi(symbol, period),
    queryFn: () =>
      goFetch<RsiResponse>(
        `/api/rsi?symbol=${encodeURIComponent(symbol.toUpperCase())}&period=${period}`,
      ),
    enabled: Boolean(symbol) && isGoApiEnabled(),
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: 1,
  })
}
