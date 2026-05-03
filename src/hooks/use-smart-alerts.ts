import { useEffect, useRef, useCallback } from "react"
import { useWalletData } from "@/hooks/use-wallet-data"
import { useLivePrices } from "@/hooks/use-live-price"
import { toast } from "sonner"

interface SmartAlert {
  type: string
  symbol: string
  title: string
  message: string
  severity: "warning" | "danger" | "info"
  timestamp: number
}

const CHECK_INTERVAL = 60_000
const ALERT_THROTTLE_MS = 5_000

function todayKey(alertType: string, symbol: string): string {
  const d = new Date().toISOString().slice(0, 10)
  return `alert:${alertType}:${symbol}:${d}`
}

function hasFiredToday(alertType: string, symbol: string): boolean {
  try {
    return localStorage.getItem(todayKey(alertType, symbol)) !== null
  } catch {
    return false
  }
}

function markFiredToday(alertType: string, symbol: string) {
  try {
    localStorage.setItem(todayKey(alertType, symbol), Date.now().toString())
  } catch {}
}

export function useSmartAlerts() {
  const { positions, cash } = useWalletData()
  const symbols = positions.map((p) => p.symbol)
  const livePrices = useLivePrices(symbols)
  const checkingRef = useRef(false)
  const lastCheckRef = useRef(0)

  const fireAlert = useCallback((alert: SmartAlert) => {
    const toastFn = alert.severity === "danger" ? toast.error : alert.severity === "warning" ? toast.warning : toast.info
    toastFn(alert.title, { description: alert.message, duration: 8000 })
    markFiredToday(alert.type, alert.symbol)

    fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: alert.type,
        symbol: alert.symbol,
        title: alert.title,
        message: alert.message,
        severity: alert.severity,
      }),
    }).catch(() => {})
  }, [])

  const checkAlerts = useCallback(async () => {
    if (checkingRef.current) return
    const now = Date.now()
    if (now - lastCheckRef.current < ALERT_THROTTLE_MS) return
    checkingRef.current = true
    lastCheckRef.current = now

    try {
      const fundamentals = new Map<string, Record<string, any>>()

      const symbolsToFetch = [...new Set(positions.map((p) => p.symbol))]
      if (symbolsToFetch.length > 0) {
        try {
          const res = await fetch(`/api/screener?q=${symbolsToFetch.join(",")}&limit=${symbolsToFetch.length}`)
          if (res.ok) {
            const data = await res.json()
            for (const r of data.results || []) {
              fundamentals.set(r.symbol.toUpperCase(), r)
            }
          }
        } catch {}
      }

      for (const pos of positions) {
        const price = livePrices[pos.symbol] ?? pos.average_cost
        const fund = fundamentals.get(pos.symbol)

        if (!hasFiredToday("rsi_oversold", pos.symbol) && fund?.rsi != null && fund.rsi < 30) {
          fireAlert({
            type: "rsi_oversold",
            symbol: pos.symbol,
            title: `${pos.symbol}: RSI Oversold (${fund.rsi.toFixed(0)})`,
            message: `RSI at ${fund.rsi.toFixed(0)} — below 30 threshold. Potential bounce area. Current price $${price.toFixed(2)}.`,
            severity: "warning",
            timestamp: now,
          })
        }

        if (!hasFiredToday("rsi_overbought", pos.symbol) && fund?.rsi != null && fund.rsi > 70) {
          fireAlert({
            type: "rsi_overbought",
            symbol: pos.symbol,
            title: `${pos.symbol}: RSI Overbought (${fund.rsi.toFixed(0)})`,
            message: `RSI at ${fund.rsi.toFixed(0)} — above 70 threshold. Potential pullback. Current price $${price.toFixed(2)}.`,
            severity: "warning",
            timestamp: now,
          })
        }

        if (!hasFiredToday("pe_extreme", pos.symbol) && fund?.pe != null) {
          if (fund.pe > 50) {
            fireAlert({
              type: "pe_overvalued",
              symbol: pos.symbol,
              title: `${pos.symbol}: High P/E (${fund.pe.toFixed(1)})`,
              message: `P/E ratio at ${fund.pe.toFixed(1)} — above 50. High valuation relative to earnings. Sector: ${fund.sector || "N/A"}.`,
              severity: "info",
              timestamp: now,
            })
          } else if (fund.pe > 0 && fund.pe < 5 && price > 5) {
            fireAlert({
              type: "pe_undervalued",
              symbol: pos.symbol,
              title: `${pos.symbol}: Low P/E (${fund.pe.toFixed(1)})`,
              message: `P/E ratio at ${fund.pe.toFixed(1)} — below 5. Potentially undervalued or earnings distress.`,
              severity: "info",
              timestamp: now,
            })
          }
        }

        if (!hasFiredToday("big_move", pos.symbol) && fund?.changePercent != null) {
          if (Math.abs(fund.changePercent) > 5) {
            const dir = fund.changePercent > 0 ? "up" : "down"
            fireAlert({
              type: "big_move",
              symbol: pos.symbol,
              title: `${pos.symbol}: Big Move (${fund.changePercent >= 0 ? "+" : ""}${fund.changePercent.toFixed(1)}%)`,
              message: `Price moved ${dir} ${Math.abs(fund.changePercent).toFixed(1)}% today to $${price.toFixed(2)}. High volatility.`,
              severity: "warning",
              timestamp: now,
            })
          }
        }

        if (!hasFiredToday("near_52w_high", pos.symbol)) {
          const yfQuote = await fetchYFQuote(pos.symbol)
          const high52 = yfQuote?.fiftyTwoWeekHigh
          if (high52 && high52 > 0) {
            const distPct = ((high52 - price) / high52) * 100
            if (distPct <= 3 && distPct >= -2) {
              fireAlert({
                type: "near_52w_high",
                symbol: pos.symbol,
                title: `${pos.symbol}: Near 52-Week High`,
                message: `Price $${price.toFixed(2)} is ${distPct.toFixed(1)}% below 52-week high ($${high52.toFixed(2)}). Breakout potential.`,
                severity: "info",
                timestamp: now,
              })
            }
          }
        }

        if (!hasFiredToday("near_52w_low", pos.symbol)) {
          const yfQuote = await fetchYFQuote(pos.symbol)
          const low52 = yfQuote?.fiftyTwoWeekLow
          if (low52 && low52 > 0) {
            const distPct = ((price - low52) / low52) * 100
            if (distPct <= 3 && distPct >= -2) {
              fireAlert({
                type: "near_52w_low",
                symbol: pos.symbol,
                title: `${pos.symbol}: Near 52-Week Low`,
                message: `Price $${price.toFixed(2)} is ${distPct.toFixed(1)}% above 52-week low ($${low52.toFixed(2)}). Breakdown risk.`,
                severity: "danger",
                timestamp: now,
              })
            }
          }
        }
      }

      const totalPortfolioValue = cash + positions.reduce((sum, p) => {
        const price = livePrices[p.symbol] ?? p.average_cost
        return sum + price * p.quantity
      }, 0)

      for (const pos of positions) {
        if (totalPortfolioValue <= 0) continue
        const price = livePrices[pos.symbol] ?? pos.average_cost
        const weight = (price * pos.quantity) / totalPortfolioValue
        if (weight > 0.4 && !hasFiredToday("concentration", pos.symbol)) {
          fireAlert({
            type: "concentration_risk",
            symbol: pos.symbol,
            title: `${pos.symbol}: Concentration Risk (${(weight * 100).toFixed(0)}%)`,
            message: `${pos.symbol} is ${(weight * 100).toFixed(0)}% of your portfolio ($${(price * pos.quantity).toFixed(0)}). Consider diversifying.`,
            severity: "warning",
            timestamp: now,
          })
        }
      }
    } finally {
      checkingRef.current = false
    }
  }, [positions, cash, livePrices, fireAlert])

  useEffect(() => {
    if (positions.length === 0) return
    const timer = setTimeout(checkAlerts, 5000)
    const interval = setInterval(checkAlerts, CHECK_INTERVAL)
    return () => {
      clearTimeout(timer)
      clearInterval(interval)
    }
  }, [positions.length, checkAlerts])
}

const yfCache = new Map<string, { data: any; ts: number }>()

async function fetchYFQuote(symbol: string): Promise<any> {
  const cached = yfCache.get(symbol)
  if (cached && Date.now() - cached.ts < 300_000) return cached.data
  try {
    const res = await fetch(`/api/yf/quote?symbols=${symbol}`)
    if (!res.ok) return null
    const data = await res.json()
    const quote = Array.isArray(data) ? data[0] : data?.[symbol]
    if (quote) {
      yfCache.set(symbol, { data: quote, ts: Date.now() })
    }
    return quote || null
  } catch {
    return null
  }
}
