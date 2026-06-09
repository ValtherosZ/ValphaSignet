import { createFileRoute } from "@tanstack/react-router"
import { generateText } from "ai"
import { createOpenAI } from "@ai-sdk/openai"

export const Route = createFileRoute("/api/ai-analyze")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        const body = await request.json()
        const { type, symbol, positions, marketData, closedTrades, balanceHistory } = body as {
          type: "alert" | "analysis" | "health_score" | "trade_review" | "market_outlook"
          symbol?: string
          positions?: any[]
          closedTrades?: any[]
          balanceHistory?: any[]
          marketData?: any
        }

        const apiKey = process.env.DEEPSEEK_API_KEY
        if (!apiKey) {
          return Response.json({ error: "DeepSeek API key not configured" }, { status: 500 })
        }

        const deepseek = createOpenAI({ baseURL: "https://api.deepseek.com", apiKey })

        const useR1 = type === "health_score" || type === "trade_review" || type === "market_outlook"
        const model = deepseek(useR1 ? "deepseek-reasoner" : "deepseek-chat")

        const prompt = buildPrompt(type, symbol, positions, marketData, closedTrades, balanceHistory)
        const maxTokens = useR1 ? 4000 : type === "trade_review" ? 1500 : 800

        try {
          const result = await generateText({ model, prompt, maxTokens, temperature: useR1 ? 0.3 : 0.4 })
          return Response.json({ analysis: result.text })
        } catch (err: any) {
          return Response.json({ error: err.message || "AI analysis failed" }, { status: 500 })
        }
      },
    },
  },
})

function buildPrompt(
  type: string,
  symbol: string | undefined,
  positions: any[] | undefined,
  marketData: any | undefined,
  closedTrades: any[] | undefined,
  balanceHistory: any[] | undefined,
): string {
  if (type === "health_score" && positions) {
    const totalInvested = positions.reduce((s, p) => s + p.quantity * p.average_cost, 0)
    const sectors = [...new Set(positions.map((p) => p.sector || "Unknown"))]
    const symbols = positions.map((p) => `${p.symbol}: ${p.quantity} shares @ $${p.average_cost.toFixed(2)} (${p.strategy || "no strategy"})`)
    const hasStopLoss = positions.filter((p) => p.stop_loss).length
    const totalBalance = balanceHistory?.length ? balanceHistory[balanceHistory.length - 1].balance : "unknown"

    return `You are a portfolio risk analyst. Analyze this portfolio and return ONLY valid JSON (no markdown, no backticks, no explanation outside the JSON):

{
  "score": <number 0-100>,
  "diversification": { "score": <0-100>, "issues": ["issue1", "issue2"] },
  "risk": { "score": <0-100>, "issues": ["issue1", "issue2"] },
  "performance": { "score": <0-100>, "issues": ["issue1", "issue2"] },
  "summary": "<2-3 sentence overall assessment>",
  "topRecommendation": "<single most important action>"
}

PORTFOLIO:
- Positions (${positions.length}): ${symbols.join(", ")}
- Total invested: $${totalInvested.toFixed(2)}
- Account balance: $${totalBalance}
- Sectors: ${sectors.join(", ")}
- Stop-loss usage: ${hasStopLoss}/${positions.length} positions
${closedTrades?.length ? `- Closed trades: ${closedTrades.length} (wins: ${closedTrades.filter((t) => t.pnl > 0).length}, losses: ${closedTrades.filter((t) => t.pnl <= 0).length})` : "- No closed trades yet"}
${closedTrades?.length ? `- Realized P&L: $${closedTrades.reduce((s, t) => s + t.pnl, 0).toFixed(2)}` : ""}

Score based on: diversification (sector spread, position sizing), risk management (stop-losses, concentration), performance (win rate, P&L trends).`
  }

  if (type === "trade_review" && closedTrades?.length) {
    const trades = closedTrades.slice(-30)
    const wins = trades.filter((t) => t.pnl > 0)
    const losses = trades.filter((t) => t.pnl <= 0)
    const avgWin = wins.length ? wins.reduce((s, t) => s + t.pnl, 0) / wins.length : 0
    const avgLoss = losses.length ? Math.abs(losses.reduce((s, t) => s + t.pnl, 0) / losses.length) : 0
    const profitFactor = avgLoss > 0 ? (wins.reduce((s, t) => s + t.pnl, 0) / losses.reduce((s, t) => s + Math.abs(t.pnl), 0)) : 0

    const tradeList = trades.map((t) =>
      `${t.closed_at?.slice(0, 10) || "?"} | ${t.symbol} | ${t.quantity}x | entry $${t.entry_price?.toFixed(2)} → exit $${t.exit_price?.toFixed(2)} | P&L $${t.pnl?.toFixed(2)} (${t.pnl_percent?.toFixed(1)}%) | ${t.strategy || "no strategy"}`
    ).join("\n")

    return `You are a trading performance coach. Review these trades and identify behavioral patterns. Be direct and specific. Use markdown formatting.

TRADE LOG (${trades.length} most recent):
${tradeList}

STATISTICS:
- Win rate: ${((wins.length / trades.length) * 100).toFixed(1)}%
- Avg win: $${avgWin.toFixed(2)} | Avg loss: $${avgLoss.toFixed(2)}
- Profit factor: ${profitFactor.toFixed(2)}
- Total P&L: $${trades.reduce((s, t) => s + t.pnl, 0).toFixed(2)}

Provide:
1. **Strengths** - what they do well
2. **Weaknesses** - patterns to fix (e.g., overtrading, revenge trades, cutting winners short, holding losers)
3. **Action Items** - 3-5 specific things to work on`
  }

  if (type === "market_outlook" && positions) {
    const sectors = [...new Set(positions.map((p) => p.sector || "Unknown"))]
    const symbols = positions.map((p) => p.symbol).join(", ")

    return `You are a market analyst. Provide a brief market outlook relevant to this portfolio. Be concise, use markdown. No disclaimers.

PORTFOLIO HOLDINGS: ${symbols}
SECTORS: ${sectors.join(", ")}
${marketData ? `CURRENT MARKET: S&P ${marketData.spyChange >= 0 ? "up" : "down"} ${Math.abs(marketData.spyChange || 0).toFixed(2)}%, VIX: ${marketData.vix || "~15"}` : ""}

Provide:
1. **Market Mood** - 1-2 sentences on current conditions
2. **Sector Watch** - which sectors are hot/cold for this portfolio
3. **Risk Alert** - any macro risks that could hit these positions
4. **Opportunity** - one actionable idea`
  }

  if (type === "alert" && symbol && marketData) {
    return `You are a trading assistant. A smart alert was triggered. Provide brief, actionable insight in 2-3 sentences max. Be specific with numbers. No disclaimers.

ALERT TRIGGERED: ${marketData.alertType} for ${symbol}
CURRENT PRICE: $${marketData.price}
${marketData.stopLoss ? `STOP-LOSS: $${marketData.stopLoss}` : ""}
${marketData.takeProfit ? `TAKE-PROFIT: $${marketData.takeProfit}` : ""}
${marketData.entryPrice ? `ENTRY PRICE: $${marketData.entryPrice} (${marketData.quantity} shares)` : ""}
${marketData.pnl !== undefined ? `P&L: $${marketData.pnl.toFixed(2)} (${marketData.pnlPct?.toFixed(1)}%)` : ""}
${marketData.rsi ? `RSI: ${marketData.rsi.toFixed(0)}` : ""}
${marketData.pe ? `P/E: ${marketData.pe.toFixed(1)}` : ""}
${marketData.sector ? `Sector: ${marketData.sector}` : ""}

PORTFOLIO CONTEXT: ${positions?.length || 0} open positions`
  }

  if (type === "analysis" && symbol && marketData) {
    return `You are a trading assistant. Provide a quick stock analysis in 3-4 sentences. Be specific with numbers. No disclaimers.

STOCK: ${symbol} (${marketData.name || ""})
PRICE: $${marketData.price}
CHANGE: ${marketData.changePercent >= 0 ? "+" : ""}${marketData.changePercent?.toFixed(2)}% today
RSI: ${marketData.rsi?.toFixed(0) || "N/A"}
P/E: ${marketData.pe?.toFixed(1) || "N/A"}
MARKET CAP: ${marketData.marketCap ? fmtCap(marketData.marketCap) : "N/A"}
52W RANGE: $${marketData.low52?.toFixed(0) || "?"} - $${marketData.high52?.toFixed(0) || "?"}
SECTOR: ${marketData.sector || "N/A"}

Give a brief bull/bear assessment and key level to watch.`
  }

  return `You are a trading assistant. The user has ${positions?.length || 0} open positions. Provide one actionable portfolio insight in 2 sentences. No disclaimers.`
}

function fmtCap(n: number): string {
  if (n >= 1e12) return (n / 1e12).toFixed(1) + "T"
  if (n >= 1e9) return (n / 1e9).toFixed(1) + "B"
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M"
  return (n / 1e3).toFixed(0) + "K"
}
