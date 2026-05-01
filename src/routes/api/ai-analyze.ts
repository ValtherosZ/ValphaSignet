import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/ai-analyze")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await request.json()
        const { type, symbol, positions, marketData } = body as {
          type: "alert" | "analysis"
          symbol?: string
          positions?: any[]
          marketData?: any
        }

        const apiKey = process.env.GEMINI_API_KEY || import.meta.env.GEMINI_API_KEY || ""
        if (!apiKey) {
          return Response.json({ error: "Gemini API key not configured" }, { status: 500 })
        }

        const prompt = buildPrompt(type, symbol, positions, marketData)

        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                  temperature: 0.3,
                  maxOutputTokens: 300,
                },
              }),
            },
          )

          if (!res.ok) {
            const err = await res.text()
            return Response.json({ error: "Gemini API error", details: err }, { status: 502 })
          }

          const data = await res.json()
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "No analysis available."

          return Response.json({ analysis: text })
        } catch (err) {
          return Response.json({ error: "Failed to get AI analysis" }, { status: 500 })
        }
      },
    },
  },
})

function buildPrompt(type: string, symbol: string | undefined, positions: any[], marketData: any): string {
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
${marketData.marketCap ? `Market Cap: ${fmtCap(marketData.marketCap)}` : ""}
${marketData.sector ? `Sector: ${marketData.sector}` : ""}

PORTFOLIO CONTEXT: ${positions?.length || 0} open positions, total value $${positions?.reduce((s: number, p: any) => s + (p.quantity * p.average_cost), 0).toFixed(0) || "unknown"}`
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
WEEKLY PERF: ${marketData.weekPerf?.toFixed(1) || "N/A"}%
DIVIDEND YIELD: ${marketData.divYield ? (marketData.divYield * 100).toFixed(2) + "%" : "N/A"}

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
