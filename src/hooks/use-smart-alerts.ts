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
  action_url: string
  timestamp: number
}

const CHECK_INTERVAL = 60_000
const ALERT_THROTTLE_MS = 5_000
const firedCache = new Map<string, number>()
const MAX_CACHE_AGE = 48 * 60 * 60 * 1000

function cleanupFiredCache() {
  const now = Date.now()
  for (const [key, ts] of firedCache) {
    if (now - ts > MAX_CACHE_AGE) firedCache.delete(key)
  }
}

const COOLDOWNS: Record<string, number> = {
  concentration_risk: 24 * 60 * 60 * 1000,
  rsi_oversold: 24 * 60 * 60 * 1000,
  rsi_overbought: 24 * 60 * 60 * 1000,
  pe_overvalued: 24 * 60 * 60 * 1000,
  pe_undervalued: 24 * 60 * 60 * 1000,
  big_move: 4 * 60 * 60 * 1000,
  near_52w_high: 24 * 60 * 60 * 1000,
  near_52w_low: 24 * 60 * 60 * 1000,
}
const DEFAULT_COOLDOWN = 24 * 60 * 60 * 1000

function getCooldown(alertType: string): number {
  return COOLDOWNS[alertType] || DEFAULT_COOLDOWN
}

function hasFiredRecently(alertType: string, symbol: string): boolean {
  cleanupFiredCache()
  const key = `${alertType}:${symbol}`
  const cooldown = getCooldown(alertType)
  const lastFired = firedCache.get(key)
  if (lastFired && Date.now() - lastFired < cooldown) return true
  try {
    const lsVal = localStorage.getItem(`alert:${alertType}:${symbol}`)
    if (lsVal) {
      const ts = parseInt(lsVal, 10)
      if (Date.now() - ts < cooldown) {
        firedCache.set(key, ts)
        return true
      }
    }
  } catch {}
  return false
}

function markFired(alertType: string, symbol: string) {
  const key = `${alertType}:${symbol}`
  const now = Date.now()
  firedCache.set(key, now)
  try {
    localStorage.setItem(`alert:${alertType}:${symbol}`, now.toString())
  } catch {}
}

export function useSmartAlerts() {
  const { positions, cash } = useWalletData()
  const positionsRef = useRef(positions)
  positionsRef.current = positions
  const cashRef = useRef(cash)
  cashRef.current = cash
  const symbols = positions.map((p) => p.symbol)
  const livePrices = useLivePrices(symbols)
  const livePricesRef = useRef(livePrices)
  livePricesRef.current = livePrices
  const checkingRef = useRef(false)
  const lastCheckRef = useRef(0)

  const fireAlert = useCallback((alert: SmartAlert) => {
    const toastFn = alert.severity === "danger" ? toast.error : alert.severity === "warning" ? toast.warning : toast.info
    toastFn(alert.title, { description: alert.message, duration: 8000 })
    markFired(alert.type, alert.symbol)

    fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: alert.type,
        symbol: alert.symbol,
        title: alert.title,
        message: alert.message,
        severity: alert.severity,
        action_url: alert.action_url,
      }),
    }).catch(() => {})
  }, [])

  const checkAlerts = useCallback(async () => {
    if (checkingRef.current) return
    const now = Date.now()
    if (now - lastCheckRef.current < ALERT_THROTTLE_MS) return
    checkingRef.current = true
    lastCheckRef.current = now

    const positions = positionsRef.current
    const cash = cashRef.current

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

      const lp = livePricesRef.current

      for (const pos of positions) {
        const fund = fundamentals.get(pos.symbol)
        const price = lp[pos.symbol] ?? fund?.price ?? pos.average_cost

        if (!hasFiredRecently("rsi_oversold", pos.symbol) && fund?.rsi != null && fund.rsi < 30) {
          fireAlert({
            type: "rsi_oversold",
            symbol: pos.symbol,
            title: `${pos.symbol}: RSI Oversold (${fund.rsi.toFixed(0)})`,
            message: `RSI at ${fund.rsi.toFixed(0)} — oversold zone. Potential bounce area. If RSI drops below 20, may not have bottomed yet. Current price $${price.toFixed(2)}. Consider scaling in with small position.`,
            severity: "warning",
            action_url: `/stock/${pos.symbol}`,
            timestamp: now,
          })
        }

        if (!hasFiredRecently("rsi_overbought", pos.symbol) && fund?.rsi != null && fund.rsi > 70) {
          fireAlert({
            type: "rsi_overbought",
            symbol: pos.symbol,
            title: `${pos.symbol}: RSI Overbought (${fund.rsi.toFixed(0)})`,
            message: `RSI at ${fund.rsi.toFixed(0)} — overbought zone. Pullback likely. Consider trailing stop to lock in gains. Current price $${price.toFixed(2)}.`,
            severity: "warning",
            action_url: `/stock/${pos.symbol}`,
            timestamp: now,
          })
        }

        if (!hasFiredRecently("pe_overvalued", pos.symbol) && fund?.pe != null && fund.pe > 50) {
          fireAlert({
            type: "pe_overvalued",
            symbol: pos.symbol,
            title: `${pos.symbol}: High P/E (${fund.pe.toFixed(1)})`,
            message: `P/E at ${fund.pe.toFixed(1)} — well above market avg (~20-25). High valuation relative to earnings. Sector: ${fund.sector || "N/A"}. Ensure growth justifies the premium.`,
            severity: "info",
            action_url: `/stock/${pos.symbol}`,
            timestamp: now,
          })
        }

        if (!hasFiredRecently("pe_undervalued", pos.symbol) && fund?.pe != null && fund.pe > 0 && fund.pe < 5 && price > 5) {
          fireAlert({
            type: "pe_undervalued",
            symbol: pos.symbol,
            title: `${pos.symbol}: Low P/E (${fund.pe.toFixed(1)})`,
            message: `P/E at ${fund.pe.toFixed(1)} — well below market avg. Potentially undervalued, or could signal earnings distress. Verify fundamentals before adding.`,
            severity: "info",
            action_url: `/stock/${pos.symbol}`,
            timestamp: now,
          })
        }

        if (!hasFiredRecently("big_move", pos.symbol) && fund?.changePercent != null && Math.abs(fund.changePercent) > 5) {
          const dir = fund.changePercent > 0 ? "up" : "down"
          fireAlert({
            type: "big_move",
            symbol: pos.symbol,
            title: `${pos.symbol}: Big Move (${fund.changePercent >= 0 ? "+" : ""}${fund.changePercent.toFixed(1)}%)`,
            message: `Price moved ${dir} ${Math.abs(fund.changePercent).toFixed(1)}% today to $${price.toFixed(2)}. High volatility — check volume and news for confirmation. ${fund.changePercent > 0 ? "Watch for follow-through buying." : "Assess if this is panic selling or fundamental change."}`,
            severity: "danger",
            action_url: `/stock/${pos.symbol}`,
            timestamp: now,
          })
        }

        if (!hasFiredRecently("near_52w_high", pos.symbol) && fund?.high52 != null && fund.high52 > 0) {
          const distPct = ((fund.high52 - price) / fund.high52) * 100
          if (distPct <= 3 && distPct >= -2) {
            fireAlert({
              type: "near_52w_high",
              symbol: pos.symbol,
              title: `${pos.symbol}: Near 52-Week High`,
              message: `Price $${price.toFixed(2)} is ${Math.abs(distPct).toFixed(1)}% ${distPct >= 0 ? "below" : "above"} 52-week high ($${fund.high52.toFixed(2)}). ${distPct >= 0 ? "Breakout potential if volume confirms." : "Already broke out — watch for support at new highs."}`,
              severity: "info",
              action_url: `/stock/${pos.symbol}`,
              timestamp: now,
            })
          }
        }

        if (!hasFiredRecently("near_52w_low", pos.symbol) && fund?.low52 != null && fund.low52 > 0) {
          const distPct = ((price - fund.low52) / fund.low52) * 100
          if (distPct <= 3 && distPct >= -2) {
            fireAlert({
              type: "near_52w_low",
              symbol: pos.symbol,
              title: `${pos.symbol}: Near 52-Week Low`,
              message: `Price $${price.toFixed(2)} is ${Math.abs(distPct).toFixed(1)}% ${distPct >= 0 ? "above" : "below"} 52-week low ($${fund.low52.toFixed(2)}). ${distPct >= 0 ? "Breakdown risk — consider tightening stop-loss." : "Already broke down — reassess position thesis."}`,
              severity: "danger",
              action_url: `/stock/${pos.symbol}`,
              timestamp: now,
            })
          }
        }
      }

      if (positions.length >= 3) {
        const totalPortfolioValue = cash + positions.reduce((sum, p) => {
          const fund = fundamentals.get(p.symbol)
          const price = lp[p.symbol] ?? fund?.price ?? p.average_cost
          return sum + price * p.quantity
        }, 0)

        for (const pos of positions) {
          if (totalPortfolioValue <= 0) continue
          const fund = fundamentals.get(pos.symbol)
          const price = lp[pos.symbol] ?? fund?.price ?? pos.average_cost
          const weight = (price * pos.quantity) / totalPortfolioValue
          if (weight > 0.6 && !hasFiredRecently("concentration_risk", pos.symbol)) {
            fireAlert({
              type: "concentration_risk",
              symbol: pos.symbol,
              title: `${pos.symbol}: Concentration Risk (${(weight * 100).toFixed(0)}%)`,
              message: `${pos.symbol} is ${(weight * 100).toFixed(0)}% of your portfolio ($${(price * pos.quantity).toFixed(0)}). Recommended max: <20% per position. Consider taking partial profits or adding other positions to diversify.`,
              severity: "warning",
              action_url: "/wallet",
              timestamp: now,
            })
          }
        }
      }
    } finally {
      checkingRef.current = false
    }
  }, [fireAlert])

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
