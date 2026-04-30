function calcVolatilityScore(prices: number[]): number {
  if (prices.length < 5) return 50
  const returns: number[] = []
  for (let i = 1; i < prices.length; i++) {
    returns.push((prices[i] - prices[i - 1]) / prices[i - 1])
  }
  const mean = returns.reduce((s, r) => s + r, 0) / returns.length
  const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / returns.length
  const annualizedVol = Math.sqrt(variance) * Math.sqrt(252)

  if (annualizedVol < 0.15) return 90 + (0.15 - annualizedVol) * 66
  if (annualizedVol < 0.25) return 70 + (0.25 - annualizedVol) * 200
  if (annualizedVol < 0.40) return 50 + (0.40 - annualizedVol) * 133
  return Math.max(0, 50 - (annualizedVol - 0.40) * 200)
}

function calcValuationScore(pe: number | null, peg: number | null): number {
  if (!pe || pe <= 0) return 50
  if (peg && peg > 0) {
    if (peg < 0.5) return 90
    if (peg < 1.0) return 75 + (1.0 - peg) * 30
    if (peg < 1.5) return 60 + (1.5 - peg) * 30
    if (peg < 2.0) return 40 + (2.0 - peg) * 40
    return Math.max(10, 40 - (peg - 2.0) * 30)
  }
  if (pe < 10) return 70
  if (pe < 15) return 80
  if (pe < 20) return 70
  if (pe < 30) return 55
  if (pe < 50) return 40
  return Math.max(10, 40 - (pe - 50) * 0.5)
}

function calcMomentumScore(rsi: number | null, macdLine: number | null, macdSignal: number | null, macdHist: number | null): number {
  let score = 50
  if (rsi !== null) {
    if (rsi < 30) score += 20
    else if (rsi < 40) score += 15
    else if (rsi < 55) score += 10
    else if (rsi < 65) score += 5
    else if (rsi < 70) score -= 5
    else if (rsi < 80) score -= 10
    else score -= 20
  }
  if (macdLine !== null && macdSignal !== null) {
    if (macdLine > macdSignal) score += 15
    else score -= 10
    if (macdHist !== null) {
      if (macdHist > 0) score += 5
      else score -= 5
    }
  }
  return Math.max(0, Math.min(100, score))
}

export interface HealthResult {
  total: number
  volatility: number
  valuation: number
  momentum: number
  status: "healthy" | "warning" | "danger"
}

export function calculateHealthScore(params: {
  priceHistory: number[]
  peRatio: number | null
  pegRatio: number | null
  rsi14: number | null
  macdLine: number | null
  macdSignal: number | null
  macdHistogram: number | null
}): HealthResult {
  const vol = calcVolatilityScore(params.priceHistory)
  const val = calcValuationScore(params.peRatio, params.pegRatio)
  const mom = calcMomentumScore(params.rsi14, params.macdLine, params.macdSignal, params.macdHistogram)

  const total = Math.round(vol * 0.3 + val * 0.35 + mom * 0.35)
  const clamped = Math.max(0, Math.min(100, total))
  const status: HealthResult["status"] = clamped >= 70 ? "healthy" : clamped >= 40 ? "warning" : "danger"

  return { total: clamped, volatility: Math.round(vol), valuation: Math.round(val), momentum: Math.round(mom), status }
}
