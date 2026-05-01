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
  aiAnalysis?: string
  timestamp: number
}

const TITLE_MAP: Record<string, (symbol: string, detail: string) => string> = {
  stop_loss_warning: (s) => `${s}: Stop-Loss Warning`,
  take_profit_target: (s) => `${s}: Take-Profit Target`,
  rsi_oversold: (s, d) => `${s}: RSI Oversold (${d})`,
  rsi_overbought: (s, d) => `${s}: RSI Overbought (${d})`,
  concentration_risk: (s, d) => `${s}: Concentration Risk (${d})`,
}

const CHECK_INTERVAL = 60_000
const COOLDOWN_MS = 5 * 60 * 1000
const SL_PROXIMITY_PCT = 0.05
const TP_PROXIMITY_PCT = 0.03

export function useSmartAlerts() {
  const { positions } = useWalletData()
  const symbols = positions.map((p) => p.symbol)
  const livePrices = useLivePrices(symbols)
  const lastAlertRef = useRef<Map<string, number>>(new Map())
  const alertsRef = useRef<SmartAlert[]>([])
  const checkingRef = useRef(false)

  const getFundamentals = useCallback(async (symbol: string) => {
    try {
      const res = await fetch(`/api/screener?q=${symbol}&limit=1`)
      if (!res.ok) return null
      const data = await res.json()
      return data.results?.[0] || null
    } catch {
      return null
    }
  }, [])

  const getAIAnalysis = useCallback(async (alert: SmartAlert, position: any) => {
    try {
      const fundamentals = await getFundamentals(alert.symbol)
      const res = await fetch("/api/ai-analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "alert",
          symbol: alert.symbol,
          positions: positions.map((p) => ({
            symbol: p.symbol,
            quantity: p.quantity,
            average_cost: p.average_cost,
          })),
          marketData: {
            alertType: alert.type,
            price: livePrices[alert.symbol] ?? position.average_cost,
            stopLoss: position.stop_loss,
            takeProfit: position.take_profit,
            entryPrice: position.average_cost,
            quantity: position.quantity,
            pnl: (livePrices[alert.symbol] ?? position.average_cost) - position.average_cost,
            pnlPct: ((livePrices[alert.symbol] ?? position.average_cost) - position.average_cost) / position.average_cost * 100,
            rsi: fundamentals?.rsi,
            pe: fundamentals?.pe,
            marketCap: fundamentals?.marketCap,
            sector: fundamentals?.sector,
          },
        }),
      })
      if (!res.ok) return null
      const data = await res.json()
      return data.analysis || null
    } catch {
      return null
    }
  }, [positions, livePrices, getFundamentals])

  const checkAlerts = useCallback(async () => {
    if (checkingRef.current) return
    checkingRef.current = true

    try {
      const now = Date.now()
      const newAlerts: SmartAlert[] = []

      for (const pos of positions) {
        const price = livePrices[pos.symbol]
        if (!price) continue

        const key = (alertType: string) => `${pos.symbol}:${alertType}`
        const isCoolingDown = (alertType: string) => {
          const last = lastAlertRef.current.get(key(alertType))
          return last ? now - last < COOLDOWN_MS : false
        }

        if (pos.stop_loss) {
          const distance = (price - pos.stop_loss) / pos.stop_loss
          if (distance <= SL_PROXIMITY_PCT && distance > -0.5) {
            if (!isCoolingDown("sl_warning")) {
              const alert: SmartAlert = {
                type: "stop_loss_warning",
                symbol: pos.symbol,
                title: TITLE_MAP.stop_loss_warning(pos.symbol, ""),
                message: `${pos.symbol} at $${price.toFixed(2)}, stop-loss at $${pos.stop_loss.toFixed(2)} (${(distance * 100).toFixed(1)} away)`,
                severity: distance <= 0 ? "danger" : "warning",
                timestamp: now,
              }
              const ai = await getAIAnalysis(alert, pos)
              alert.aiAnalysis = ai || undefined
              newAlerts.push(alert)
              lastAlertRef.current.set(key("sl_warning"), now)
            }
          }
        }

        if (pos.take_profit) {
          const distance = (pos.take_profit - price) / pos.take_profit
          if (distance <= TP_PROXIMITY_PCT && distance > -0.5) {
            if (!isCoolingDown("tp_target")) {
              const alert: SmartAlert = {
                type: "take_profit_target",
                symbol: pos.symbol,
                title: TITLE_MAP.take_profit_target(pos.symbol, ""),
                message: `${pos.symbol} at $${price.toFixed(2)}, take-profit at $${pos.take_profit.toFixed(2)} (${(distance * 100).toFixed(1)} away)`,
                severity: "info",
                timestamp: now,
              }
              const ai = await getAIAnalysis(alert, pos)
              alert.aiAnalysis = ai || undefined
              newAlerts.push(alert)
              lastAlertRef.current.set(key("tp_target"), now)
            }
          }
        }

        const fundamentals = await getFundamentals(pos.symbol)
        if (fundamentals?.rsi) {
          if (fundamentals.rsi < 30 && !isCoolingDown("rsi_oversold")) {
            const alert: SmartAlert = {
              type: "rsi_oversold",
              symbol: pos.symbol,
              title: TITLE_MAP.rsi_oversold(pos.symbol, fundamentals.rsi.toFixed(0)),
              message: `${pos.symbol} RSI at ${fundamentals.rsi.toFixed(0)}, below 30 threshold`,
              severity: "warning",
              timestamp: now,
            }
            const ai = await getAIAnalysis(alert, pos)
            alert.aiAnalysis = ai || undefined
            newAlerts.push(alert)
            lastAlertRef.current.set(key("rsi_oversold"), now)
          }
          if (fundamentals.rsi > 70 && !isCoolingDown("rsi_overbought")) {
            const alert: SmartAlert = {
              type: "rsi_overbought",
              symbol: pos.symbol,
              title: TITLE_MAP.rsi_overbought(pos.symbol, fundamentals.rsi.toFixed(0)),
              message: `${pos.symbol} RSI at ${fundamentals.rsi.toFixed(0)}, above 70 threshold`,
              severity: "warning",
              timestamp: now,
            }
            const ai = await getAIAnalysis(alert, pos)
            alert.aiAnalysis = ai || undefined
            newAlerts.push(alert)
            lastAlertRef.current.set(key("rsi_overbought"), now)
          }
        }
      }

      const totalValue = positions.reduce((sum, p) => {
        const price = livePrices[p.symbol] ?? p.average_cost
        return sum + price * p.quantity
      }, 0)

      for (const pos of positions) {
        const price = livePrices[pos.symbol] ?? pos.average_cost
        const weight = (price * pos.quantity) / totalValue
        if (weight > 0.4 && !lastAlertRef.current.has("_concentration:" + pos.symbol)) {
          const alert: SmartAlert = {
            type: "concentration_risk",
            symbol: pos.symbol,
            title: TITLE_MAP.concentration_risk(pos.symbol, (weight * 100).toFixed(0) + "%"),
            message: `${pos.symbol} is ${(weight * 100).toFixed(0)}% of your portfolio ($${(price * pos.quantity).toFixed(0)})`,
            severity: "warning",
            timestamp: now,
          }
          const ai = await getAIAnalysis(alert, pos)
          alert.aiAnalysis = ai || undefined
          newAlerts.push(alert)
          lastAlertRef.current.set("_concentration:" + pos.symbol, now)
        }
      }

      for (const alert of newAlerts) {
        alertsRef.current = [alert, ...alertsRef.current].slice(0, 50)
        const toastFn = alert.severity === "danger" ? toast.error : alert.severity === "warning" ? toast.warning : toast.info
        toastFn(alert.title, {
          description: alert.aiAnalysis || alert.message,
          duration: 8000,
        })

        try {
          await fetch("/api/notifications", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: alert.type,
              symbol: alert.symbol,
              title: alert.title,
              message: alert.message,
              ai_analysis: alert.aiAnalysis,
              severity: alert.severity,
            }),
          })
        } catch {}
      }
    } finally {
      checkingRef.current = false
    }
  }, [positions, livePrices, getAIAnalysis, getFundamentals])

  useEffect(() => {
    if (positions.length === 0) return
    const timer = setTimeout(() => {
      checkAlerts()
    }, 5000)
    const interval = setInterval(checkAlerts, CHECK_INTERVAL)
    return () => {
      clearTimeout(timer)
      clearInterval(interval)
    }
  }, [positions.length, checkAlerts])

  return { alerts: alertsRef.current }
}
