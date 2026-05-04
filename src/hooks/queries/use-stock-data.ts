import { useQuery } from "@tanstack/react-query"
import { FMPProfileResponseSchema, InsiderTradesResponseSchema, DCFValuationSchema } from "@/lib/api/schemas/fmp.schema"
import { CompanyFactsResponseSchema, SECFilingsResponseSchema } from "@/lib/api/schemas/sec.schema"
import { mergeFinancialData, type UnifiedFinancialMetrics } from "@/lib/api/data-merger"

async function fetchJSON<T>(url: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(url)
    if (!res.ok) return fallback
    const data = await res.json()
    return data
  } catch {
    return fallback
  }
}

export function useCompanyProfile(symbol: string) {
  return useQuery({
    queryKey: ["fmp", "profile", symbol],
    queryFn: async () => {
      const raw = await fetchJSON("/api/fmp/profile?symbol=" + symbol, { profile: null, rating: null })
      return FMPProfileResponseSchema.parse(raw)
    },
    staleTime: 30 * 60_000,
    enabled: !!symbol,
  })
}

export function useInsiderTrades(symbol: string) {
  return useQuery({
    queryKey: ["fmp", "insider-trading", symbol],
    queryFn: async () => {
      const raw = await fetchJSON("/api/fmp/insider-trading?symbol=" + symbol, [])
      return InsiderTradesResponseSchema.parse(raw)
    },
    staleTime: 15 * 60_000,
    enabled: !!symbol,
  })
}

export function useDCFValuation(symbol: string) {
  return useQuery({
    queryKey: ["fmp", "dcf", symbol],
    queryFn: async () => {
      const raw = await fetchJSON("/api/fmp/dcf?symbol=" + symbol, {})
      return DCFValuationSchema.parse(raw)
    },
    staleTime: 30 * 60_000,
    enabled: !!symbol,
  })
}

export function useSECFilings(symbol: string, formType?: string, limit = 15) {
  const params = new URLSearchParams({ symbol, limit: String(limit) })
  if (formType) params.set("form", formType)
  return useQuery({
    queryKey: ["sec", "filings", symbol, formType, limit],
    queryFn: async () => {
      const raw = await fetchJSON("/api/sec/filings?" + params, [])
      return SECFilingsResponseSchema.parse(raw)
    },
    staleTime: 30 * 60_000,
    enabled: !!symbol,
  })
}

export function useSECFacts(symbol: string) {
  return useQuery({
    queryKey: ["sec", "facts", symbol],
    queryFn: async () => {
      const raw = await fetchJSON("/api/sec/facts?symbol=" + symbol + "&structured=true", { symbol: "", facts: [] })
      return CompanyFactsResponseSchema.parse(raw)
    },
    staleTime: 60 * 60_000,
    enabled: !!symbol,
  })
}

export function usePriceHistory(symbol: string, hours = 24) {
  return useQuery({
    queryKey: ["price-history", symbol, hours],
    queryFn: () => fetchJSON("/api/price-history?symbol=" + symbol + "&hours=" + hours, []),
    staleTime: 5 * 60_000,
    enabled: !!symbol,
  })
}

export function useUnifiedFinancials(symbol: string) {
  const profileQuery = useCompanyProfile(symbol)
  const dcfQuery = useDCFValuation(symbol)
  const secFactsQuery = useSECFacts(symbol)

  const isLoading = profileQuery.isLoading || dcfQuery.isLoading || secFactsQuery.isLoading

  const data: UnifiedFinancialMetrics | null = (() => {
    if (!profileQuery.data && !dcfQuery.data && !secFactsQuery.data?.facts?.length) return null
    return mergeFinancialData({
      symbol,
      profile: profileQuery.data?.profile || undefined,
      rating: profileQuery.data?.rating || undefined,
      dcf: dcfQuery.data || undefined,
      secFacts: secFactsQuery.data?.facts || [],
    })
  })()

  return {
    data,
    isLoading,
    isError: profileQuery.isError && dcfQuery.isError && secFactsQuery.isError,
    error: profileQuery.error || dcfQuery.error || secFactsQuery.error,
  }
}
