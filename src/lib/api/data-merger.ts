import type { SECCompanyFact } from "@/lib/api/sec-edgar"
import { getLatestValue } from "@/lib/api/sec-edgar"

export interface UnifiedFinancialMetrics {
  symbol: string
  companyName: string | null
  sector: string | null
  industry: string | null
  website: string | null
  ceo: string | null
  description: string | null
  marketCap: number | null
  beta: number | null
  peRatio: number | null
  forwardPE: number | null
  eps: number | null
  revenue: number | null
  netIncome: number | null
  grossProfit: number | null
  operatingIncome: number | null
  totalAssets: number | null
  totalLiabilities: number | null
  stockholdersEquity: number | null
  longTermDebt: number | null
  cash: number | null
  rdExpense: number | null
  sharesOutstanding: number | null
  debtToEquity: number | null
  returnOnEquity: number | null
  grossMargin: number | null
  operatingMargin: number | null
  netMargin: number | null
  dcfValue: number | null
  currentPrice: number | null
  dcfUpside: number | null
  ratingScore: number | null
  ratingRecommendation: string | null
  secFacts: SECCompanyFact[]
}

export function mergeFinancialData(params: {
  symbol: string
  profile?: any
  rating?: any
  dcf?: any
  secFacts: SECCompanyFact[]
}): UnifiedFinancialMetrics {
  const { symbol, profile, rating, dcf, secFacts } = params

  const revenue = getLatestValue(secFacts, "Revenues") ?? getLatestValue(secFacts, "RevenueFromContractWithCustomerExcludingAssessedTax")
  const netIncome = getLatestValue(secFacts, "NetIncomeLoss")
  const grossProfit = getLatestValue(secFacts, "GrossProfit")
  const operatingIncome = getLatestValue(secFacts, "OperatingIncomeLoss")
  const totalAssets = getLatestValue(secFacts, "TotalAssets")
  const totalLiabilities = getLatestValue(secFacts, "TotalLiabilities")
  const stockholdersEquity = getLatestValue(secFacts, "StockholdersEquity")
  const longTermDebt = getLatestValue(secFacts, "LongTermDebt")
  const cash = getLatestValue(secFacts, "CashAndCashEquivalentsAtCarryingValue")
  const rdExpense = getLatestValue(secFacts, "ResearchAndDevelopmentExpense")
  const sharesOutstanding = getLatestValue(secFacts, "CommonStockSharesOutstanding")
  const epsBasic = getLatestValue(secFacts, "EarningsPerShareBasic")

  const debtToEquity = totalLiabilities && stockholdersEquity && stockholdersEquity !== 0
    ? totalLiabilities / stockholdersEquity
    : null

  const returnOnEquity = netIncome && stockholdersEquity && stockholdersEquity !== 0
    ? netIncome / stockholdersEquity
    : null

  const grossMargin = grossProfit && revenue && revenue !== 0
    ? grossProfit / revenue
    : null

  const operatingMargin = operatingIncome && revenue && revenue !== 0
    ? operatingIncome / revenue
    : null

  const netMargin = netIncome && revenue && revenue !== 0
    ? netIncome / revenue
    : null

  const dcfValue = dcf?.dcf ?? null
  const currentPrice = dcf?.stockPrice ?? profile?.price ?? null
  const dcfUpside = dcfValue && currentPrice && currentPrice !== 0
    ? ((dcfValue - currentPrice) / currentPrice) * 100
    : null

  return {
    symbol,
    companyName: profile?.companyName || null,
    sector: profile?.sector || null,
    industry: profile?.industry || null,
    website: profile?.website || null,
    ceo: profile?.ceo || null,
    description: profile?.description || null,
    marketCap: profile?.mktCap ?? profile?.marketCap ?? null,
    beta: profile?.beta ?? null,
    peRatio: profile?.pe ?? null,
    forwardPE: null,
    eps: epsBasic,
    revenue,
    netIncome,
    grossProfit,
    operatingIncome,
    totalAssets,
    totalLiabilities,
    stockholdersEquity,
    longTermDebt,
    cash,
    rdExpense,
    sharesOutstanding,
    debtToEquity,
    returnOnEquity,
    grossMargin,
    operatingMargin,
    netMargin,
    dcfValue,
    currentPrice,
    dcfUpside,
    ratingScore: rating?.ratingScore ?? null,
    ratingRecommendation: rating?.ratingRecommendation || null,
    secFacts,
  }
}
