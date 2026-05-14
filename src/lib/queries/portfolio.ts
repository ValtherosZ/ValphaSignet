import { useQuery } from "@tanstack/react-query"
import { queryKeys } from "@/lib/queries/keys"
import { fetchPortfolioAssets } from "@/lib/server/portfolio"

export function usePortfolio() {
  return useQuery({
    queryKey: queryKeys.portfolio.assets(),
    queryFn: () => fetchPortfolioAssets(),
    staleTime: 10_000,
  })
}

async function fetchQuotesForSymbols(symbols: string[]): Promise<Record<string, any>> {
  if (symbols.length === 0) return {}
  const res = await fetch(`/api/quotes?symbols=${symbols.join(",")}`)
  if (!res.ok) return {}
  return res.json()
}

export function useQuotes(symbols: string[]) {
  return useQuery({
    queryKey: queryKeys.quotes.bySymbols(symbols.sort()),
    queryFn: () => fetchQuotesForSymbols(symbols),
    enabled: symbols.length > 0,
    staleTime: 30_000,
    refetchInterval: 30_000,
  })
}

export function usePortfolioWithQuotes() {
  const portfolio = usePortfolio()
  const symbols = portfolio.data?.positions?.map((p: any) => p.symbol) || []
  const quotes = useQuotes(symbols)

  const holdings = (portfolio.data?.positions || []).map((pos: any) => {
    const quote = quotes.data?.[pos.symbol]
    return {
      symbol: pos.symbol,
      name: pos.symbol,
      shares: pos.quantity,
      price: quote?.price || pos.average_cost,
      change: quote?.change || 0,
      changePercent: quote?.changePercent || 0,
      value: pos.quantity * (quote?.price || pos.average_cost),
    }
  })

  const totalValue = holdings.reduce((sum: number, h: any) => sum + h.value, 0)
  const totalChange = holdings.reduce((sum: number, h: any) => sum + h.change * h.shares, 0)
  const totalChangePercent = totalValue > 0 ? (totalChange / (totalValue - totalChange)) * 100 : 0

  return {
    ...portfolio.data,
    holdings,
    totalValue,
    totalChange,
    totalChangePercent,
    loading: portfolio.isLoading,
    error: portfolio.error?.message || null,
    isDemo: Object.keys(quotes.data || {}).length === 0 && symbols.length > 0 && !quotes.isLoading,
    refetch: () => { portfolio.refetch(); quotes.refetch() },
  }
}
