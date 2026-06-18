import { createContext, useContext } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { queryKeys } from "@/lib/queries/keys"
import { getCachedUserId } from "@/lib/auth-fetch"

const QuotesContext = createContext<Record<string, number>>({})
const StaleSymbolsContext = createContext<string[]>([])

export function useLivePricesFromContext(): Record<string, number> {
  return useContext(QuotesContext)
}

export function useStaleSymbols(): string[] {
  return useContext(StaleSymbolsContext)
}

export { QuotesContext, StaleSymbolsContext }

export interface WalletPosition {
  id: string
  symbol: string
  name: string
  quantity: number
  average_cost: number
  strategy_id: string | null
  stop_loss: number | null
  take_profit: number | null
  notes: string | null
}

export interface WalletStrategy {
  id: string
  name: string
  description: string | null
  color: string
}

export interface WalletClosedTrade {
  id: string
  symbol: string
  strategy_id: string | null
  entry_price: number
  exit_price: number
  quantity: number
  pnl: number
  pnl_percent: number
  closed_at: string
}

export interface WalletData {
  positions: WalletPosition[]
  strategies: WalletStrategy[]
  closedTrades: WalletClosedTrade[]
  cash: number
  loading: boolean
  error: string | null
  reload: () => void
  livePrices: Record<string, number>
}

async function fetchPortfolio() {
  const res = await fetch("/api/assets")
  if (res.status === 401) {
    // Not authenticated yet — return empty instead of erroring.
    return { positions: [], closedTrades: [], strategies: [], cash: 0 }
  }
  if (!res.ok) throw new Error(`Failed to load wallet data (${res.status})`)
  return res.json()
}

export function invalidatePortfolio() {
  const queryClient = (window as any).__queryClient
  if (queryClient) {
    queryClient.invalidateQueries({ queryKey: queryKeys.portfolio.assets() })
  }
}

// Optimistically drop a position from the cached portfolio so the UI updates
// instantly on close, before the server round-trip finishes. Returns the prior
// snapshot so the caller can roll back if the mutation fails.
export function optimisticallyRemovePosition(id: string, cashDelta: number): any {
  const queryClient = (window as any).__queryClient
  if (!queryClient) return null
  const key = queryKeys.portfolio.assets()
  const prev = queryClient.getQueryData(key)
  if (prev) {
    queryClient.setQueryData(key, {
      ...prev,
      positions: (prev.positions || []).filter((p: any) => p.id !== id),
      cash: typeof prev.cash === "number" ? prev.cash + cashDelta : prev.cash,
    })
  }
  return prev
}

export function restorePortfolio(prev: any) {
  const queryClient = (window as any).__queryClient
  if (queryClient && prev) queryClient.setQueryData(queryKeys.portfolio.assets(), prev)
}

export function serverFnHeaders() {
  const userId = getCachedUserId()
  const headers: Record<string, string> = {}
  if (userId) headers["x-clerk-user-id"] = userId
  return headers
}

export function useWalletData(): WalletData {
  const queryClient = useQueryClient()

  const query = useQuery({
    queryKey: queryKeys.portfolio.assets(),
    queryFn: fetchPortfolio,
    staleTime: 30_000,
    refetchInterval: 30_000,
    retry: 1,
  })

  const data = query.data
  const positions: WalletPosition[] = data?.positions || []
  const strategies: WalletStrategy[] = data?.strategies || []
  const closedTrades: WalletClosedTrade[] = data?.closedTrades || []
  const cash: number = data?.cash ?? 0

  const livePrices = useLivePricesFromContext()

  return {
    positions,
    strategies,
    closedTrades,
    cash,
    loading: query.isLoading,
    error: query.error?.message || null,
    reload: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.portfolio.assets() })
    },
    livePrices,
  }
}

export function useWalletContext(): WalletData {
  return useWalletData()
}
