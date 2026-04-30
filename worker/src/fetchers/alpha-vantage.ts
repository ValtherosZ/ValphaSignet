import { fundamentalsCache, FUNDAMENTALS_TTL } from "../cache.js"

const ALPHA_KEY = process.env.ALPHA_VANTAGE_API_KEY || "demo"

export interface RSIResult {
  rsi: number | null
  macdLine: number | null
  macdSignal: number | null
  macdHistogram: number | null
}

export async function fetchRSI(symbol: string): Promise<number | null> {
  const cached = fundamentalsCache.get(`rsi:${symbol}`)
  if (cached !== undefined) return cached

  if (ALPHA_KEY === "demo") {
    const hash = symbol.charCodeAt(0) * 7 + symbol.length * 13
    const simulated = 30 + (hash % 50)
    fundamentalsCache.set(`rsi:${symbol}`, simulated, FUNDAMENTALS_TTL)
    return simulated
  }

  try {
    const res = await fetch(
      `https://www.alphavantage.co/query?function=RSI&symbol=${symbol}&interval=daily&time_period=14&series_type=close&apikey=${ALPHA_KEY}`
    )
    if (!res.ok) return null
    const data = await res.json()
    const rsiData = data["Technical Analysis: RSI"]
    if (!rsiData) return null

    const latest = Object.values(rsiData)[0] as any
    const rsi = parseFloat(latest?.RSI)
    if (isNaN(rsi)) return null

    fundamentalsCache.set(`rsi:${symbol}`, rsi, FUNDAMENTALS_TTL)
    return rsi
  } catch {
    return null
  }
}

export async function fetchMACD(symbol: string): Promise<{ macdLine: number; macdSignal: number; macdHistogram: number } | null> {
  const cached = fundamentalsCache.get(`macd:${symbol}`)
  if (cached) return cached as any

  if (ALPHA_KEY === "demo") {
    const result = { macdLine: 0.5 + Math.random() * 2, macdSignal: 0.3 + Math.random() * 1.5, macdHistogram: 0.2 + Math.random() * 0.5 }
    fundamentalsCache.set(`macd:${symbol}`, result, FUNDAMENTALS_TTL)
    return result
  }

  try {
    const res = await fetch(
      `https://www.alphavantage.co/query?function=MACD&symbol=${symbol}&interval=daily&series_type=close&apikey=${ALPHA_KEY}`
    )
    if (!res.ok) return null
    const data = await res.json()
    const macdData = data["Technical Analysis: MACD"]
    if (!macdData) return null

    const latest = Object.values(macdData)[0] as any
    const result = {
      macdLine: parseFloat(latest?.MACD || "0"),
      macdSignal: parseFloat(latest?.MACD_Signal || "0"),
      macdHistogram: parseFloat(latest?.MACD_Hist || "0"),
    }
    fundamentalsCache.set(`macd:${symbol}`, result, FUNDAMENTALS_TTL)
    return result
  } catch {
    return null
  }
}
