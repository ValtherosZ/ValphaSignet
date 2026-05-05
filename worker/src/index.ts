import "dotenv/config"
import { supabase, DEFAULT_USER_ID } from "./db.js"
import { fetchFinnhubPrices, fetchFinnhubCompany, fetchFinnhubFinancials } from "./fetchers/finnhub.js"
import { fetchRSI, fetchMACD } from "./fetchers/alpha-vantage.js"
import { checkAlerts } from "./alert-engine.js"
import { calculateHealthScore } from "./health-score.js"

const POLL_INTERVAL = (parseInt(process.env.POLL_INTERVAL_MINUTES || "5")) * 60 * 1000

async function getActiveSymbols(): Promise<string[]> {
  const { data } = await supabase
    .from("assets")
    .select("symbol")
    .eq("user_id", DEFAULT_USER_ID)
    .eq("is_active", true)
  return (data || []).map((a: any) => a.symbol)
}

async function getPriceHistory(symbol: string): Promise<number[]> {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
  const { data } = await supabase
    .from("price_history")
    .select("price")
    .eq("symbol", symbol)
    .gte("recorded_at", since)
    .order("recorded_at", { ascending: true })
  return (data || []).map((p: any) => Number(p.price))
}

async function runCycle() {
  const startTime = Date.now()
  console.log(`[${new Date().toISOString()}] Worker cycle started`)

  try {
    const symbols = await getActiveSymbols()
    if (symbols.length === 0) {
      console.log("No active positions. Skipping.")
      return
    }

    console.log(`Fetching data for: ${symbols.join(", ")}`)

    const prices = await fetchFinnhubPrices(symbols)

    const fundamentalsMap = new Map<string, Record<string, any>>()

    for (const symbol of symbols) {
      const price = prices.get(symbol)
      if (!price) continue

      const [company, financials, rsi, macd] = await Promise.all([
        fetchFinnhubCompany(symbol),
        fetchFinnhubFinancials(symbol),
        fetchRSI(symbol),
        fetchMACD(symbol),
      ])

      const priceHistory = await getPriceHistory(symbol)

      const fundRecord: Record<string, any> = {
        symbol,
        price,
        market_cap: company?.marketCapitalization ? company.marketCapitalization * 1e6 : financials?.marketCapitalization,
        pe_ratio: financials?.peNormalizedAnnual ?? financials?.peInclusiveOfExtraItemsTTM ?? null,
        forward_pe: financials?.peNormalizedAnnual ?? null,
        peg_ratio: null,
        eps: financials?.epsInclusiveOfExtraItemsTTM ?? null,
        dividend_yield: financials?.dividendYieldIndicatedAnnual ?? null,
        rsi_14: rsi ?? null,
        macd_line: macd?.macdLine ?? null,
        macd_signal: macd?.macdSignal ?? null,
        macd_histogram: macd?.macdHistogram ?? null,
        volume: null,
        sector: company?.finnhubIndustry ?? null,
        industry: company?.finnhubIndustry ?? null,
      }

      const health = calculateHealthScore({
        priceHistory: priceHistory.length > 0 ? priceHistory : [price],
        peRatio: fundRecord.pe_ratio,
        pegRatio: fundRecord.peg_ratio,
        rsi14: fundRecord.rsi_14,
        macdLine: fundRecord.macd_line,
        macdSignal: fundRecord.macd_signal,
        macdHistogram: fundRecord.macd_histogram,
      })

      fundRecord.health_score = health.total
      fundRecord.health_status = health.status
      fundRecord.volatility_30d = health.volatility / 100

      fundamentalsMap.set(symbol, fundRecord)

      const { error: fundError } = await supabase
        .from("fundamental_data")
        .insert(fundRecord)
      if (fundError) console.error(`Failed to insert fundamentals for ${symbol}:`, fundError.message)

      const { error: priceError } = await supabase
        .from("price_history")
        .insert({ symbol, price, volume: null })
      if (priceError) console.error(`Failed to insert price history for ${symbol}:`, priceError.message)
    }

    await checkAlerts(prices, fundamentalsMap)

    const elapsed = Date.now() - startTime
    console.log(`Worker cycle completed in ${elapsed}ms`)
  } catch (err) {
    console.error("Worker cycle error:", err)
  }
}

async function main() {
  console.log("ValphaSignet Worker starting...")
  console.log(`Poll interval: ${POLL_INTERVAL / 1000}s`)

  await runCycle()

  setInterval(runCycle, POLL_INTERVAL)
}

main()
