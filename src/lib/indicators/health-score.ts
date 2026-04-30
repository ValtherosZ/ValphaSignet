import type { FundamentalData, PriceHistory, HealthScoreBreakdown, HealthStatus } from "../db/types"

const WEIGHTS = {
  volatility: { weight: 0.30, label: "Volatility" },
  valuation: { weight: 0.35, label: "Valuation" },
  momentum: { weight: 0.35, label: "Momentum" },
} as const

export function calculateHealthScore(fundamentals: FundamentalData, priceHistory: PriceHistory[]): HealthScoreBreakdown {
  const volatilityScore = calcVolatilityScore(priceHistory)
  const valuationScore = calcValuationScore(fundamentals)
  const momentumScore = calcMomentumScore(fundamentals)

  const total = Math.round(
    volatilityScore * WEIGHTS.volatility.weight +
    valuationScore * WEIGHTS.valuation.weight +
    momentumScore * WEIGHTS.momentum.weight
  )

  const clamped = Math.max(0, Math.min(100, total))
  const status: HealthStatus = clamped >= 70 ? "healthy" : clamped >= 40 ? "warning" : "danger"

  return {
    total: clamped,
    status,
    volatility: { score: Math.round(volatilityScore), weight: WEIGHTS.volatility.weight, label: WEIGHTS.volatility.label },
    valuation: { score: Math.round(valuationScore), weight: WEIGHTS.valuation.weight, label: WEIGHTS.valuation.label },
    momentum: { score: Math.round(momentumScore), weight: WEIGHTS.momentum.weight, label: WEIGHTS.momentum.label },
  }
}

function calcVolatilityScore(prices: PriceHistory[]): number {
  if (prices.length < 5) return 50

  const returns: number[] = []
  for (let i = 1; i < prices.length; i++) {
    const ret = (prices[i].price - prices[i - 1].price) / prices[i - 1].price
    returns.push(ret)
  }

  const mean = returns.reduce((s, r) => s + r, 0) / returns.length
  const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / returns.length
  const dailyVol = Math.sqrt(variance)
  const annualizedVol = dailyVol * Math.sqrt(252)

  // Score mapping: low volatility = high score
  // <15% annual vol = 90+, 15-25% = 70, 25-40% = 50, >40% = 20
  if (annualizedVol < 0.15) return 90 + (0.15 - annualizedVol) * 66
  if (annualizedVol < 0.25) return 70 + (0.25 - annualizedVol) * 200
  if (annualizedVol < 0.40) return 50 + (0.40 - annualizedVol) * 133
  return Math.max(0, 50 - (annualizedVol - 0.40) * 200)
}

function calcValuationScore(f: FundamentalData): number {
  if (!f.pe_ratio || f.pe_ratio <= 0) return 50

  // P/E scoring: reasonable P/E (10-20) = good, very high or negative = bad
  const pe = f.pe_ratio

  // Use PEG ratio if available (P/E / growth rate)
  if (f.peg_ratio && f.peg_ratio > 0) {
    // PEG < 1 = undervalued (high score), PEG > 2 = overvalued (low score)
    if (f.peg_ratio < 0.5) return 90
    if (f.peg_ratio < 1.0) return 75 + (1.0 - f.peg_ratio) * 30
    if (f.peg_ratio < 1.5) return 60 + (1.5 - f.peg_ratio) * 30
    if (f.peg_ratio < 2.0) return 40 + (2.0 - f.peg_ratio) * 40
    return Math.max(10, 40 - (f.peg_ratio - 2.0) * 30)
  }

  // Fallback: raw P/E scoring
  if (pe < 10) return 70
  if (pe < 15) return 80
  if (pe < 20) return 70
  if (pe < 30) return 55
  if (pe < 50) return 40
  return Math.max(10, 40 - (pe - 50) * 0.5)
}

function calcMomentumScore(f: FundamentalData): number {
  let score = 50

  // RSI component (40% of momentum score)
  if (f.rsi_14 !== null && f.rsi_14 !== undefined) {
    const rsi = f.rsi_14
    if (rsi < 30) score += 20      // Oversold = potential buy
    else if (rsi < 40) score += 15
    else if (rsi < 55) score += 10  // Neutral-bullish
    else if (rsi < 65) score += 5
    else if (rsi < 70) score -= 5
    else if (rsi < 80) score -= 10  // Overbought zone
    else score -= 20
  }

  // MACD component (60% of momentum score)
  if (f.macd_line !== null && f.macd_signal !== null) {
    const macdDiff = f.macd_line - f.macd_signal
    if (macdDiff > 0) score += 15        // Bullish crossover
    else score -= 10                      // Bearish crossover

    if (f.macd_histogram !== null) {
      if (f.macd_histogram > 0) score += 5  // Positive momentum
      else score -= 5
    }
  }

  return Math.max(0, Math.min(100, score))
}

export function calculatePortfolioHealth(
  assetFundamentals: Map<string, FundamentalData>,
  assetPriceHistories: Map<string, PriceHistory[]>
): HealthScoreBreakdown {
  let totalScore = 0
  let totalWeight = 0
  const breakdown = { volatility: 0, valuation: 0, momentum: 0 }
  let count = 0

  for (const [symbol, fundamentals] of assetFundamentals) {
    const prices = assetPriceHistories.get(symbol) || []
    const health = calculateHealthScore(fundamentals, prices)
    const weight = fundamentals.market_cap || 1
    totalScore += health.total * weight
    totalWeight += weight
    breakdown.volatility += health.volatility.score
    breakdown.valuation += health.valuation.score
    breakdown.momentum += health.momentum.score
    count++
  }

  if (count === 0) {
    return {
      total: 50,
      status: "warning",
      volatility: { score: 50, weight: 0.3, label: "Volatility" },
      valuation: { score: 50, weight: 0.35, label: "Valuation" },
      momentum: { score: 50, weight: 0.35, label: "Momentum" },
    }
  }

  const avgTotal = Math.round(totalScore / totalWeight)
  const avgVol = Math.round(breakdown.volatility / count)
  const avgVal = Math.round(breakdown.valuation / count)
  const avgMom = Math.round(breakdown.momentum / count)
  const clampedTotal = Math.max(0, Math.min(100, avgTotal))
  const status: HealthStatus = clampedTotal >= 70 ? "healthy" : clampedTotal >= 40 ? "warning" : "danger"

  return {
    total: clampedTotal,
    status,
    volatility: { score: avgVol, weight: 0.3, label: "Volatility" },
    valuation: { score: avgVal, weight: 0.35, label: "Valuation" },
    momentum: { score: avgMom, weight: 0.35, label: "Momentum" },
  }
}
