"use client"

import { useEffect, useState, useCallback, useRef } from "react"
import { Badge } from "@/components/ui/badge"
import { ArrowUpRight, ArrowDownRight, Wifi, WifiOff } from "lucide-react"
import { unifiedMarketDataAPI } from "@/lib/api/unified-market-data"

interface TickerProps {
  symbols: string[]
}

interface TickerItem {
  symbol: string
  price: number
  change: number
  changePercent: number
}

export function RealTimeTicker({ symbols }: TickerProps) {
  const [tickerData, setTickerData] = useState<TickerItem[]>([])
  const [connected, setConnected] = useState(false)
  const intervalRef = useRef<NodeJS.Timeout | null>(null)
  const symbolsRef = useRef<string[]>([])

  const fetchLivePrices = useCallback(async (syms: string[]) => {
    if (unifiedMarketDataAPI.isFinnhubDemo) {
      setConnected(false)
      return
    }

    try {
      const map = await unifiedMarketDataAPI.getQuotes(syms)
      if (map.size === 0) {
        setConnected(false)
        return
      }

      setTickerData((prev) =>
        prev.map((item) => {
          const q = map.get(item.symbol)
          return q ? { ...item, price: q.price, change: q.change, changePercent: q.changePercent } : item
        }),
      )
      setConnected(true)
    } catch {
      setConnected(false)
    }
  }, [])

  useEffect(() => {
    const symbolsString = symbols.join(",")
    const currentString = symbolsRef.current.join(",")

    if (symbols.length > 0 && symbolsString !== currentString) {
      symbolsRef.current = symbols

      const initialData = symbols.map((symbol) => {
        const demoQuote = unifiedMarketDataAPI.getDemoQuote(symbol)
        return { symbol, price: demoQuote.price, change: demoQuote.change, changePercent: demoQuote.changePercent }
      })
      setTickerData(initialData)

      fetchLivePrices(symbols)

      if (intervalRef.current) clearInterval(intervalRef.current)
      intervalRef.current = setInterval(() => fetchLivePrices(symbols), 30000)
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }
  }, [symbols, fetchLivePrices])

  const statusIcon = connected ? Wifi : WifiOff
  const statusColor = connected ? "text-green-500" : "text-yellow-500"
  const statusText = connected ? "Live" : "Demo"
  const StatusIcon = statusIcon

  return (
    <div className="bg-muted/50 border-y py-2">
      <div className="flex items-center gap-4 px-4">
        <div className="flex items-center gap-2">
          <StatusIcon className={`h-4 w-4 ${statusColor}`} />
          <span className="text-sm font-medium">{statusText}</span>
        </div>

        <div className="flex gap-6 overflow-x-auto">
          {tickerData.map((item) => (
            <div key={item.symbol} className="flex items-center gap-2 whitespace-nowrap">
              <span className="font-medium">{item.symbol}</span>
              <span className="text-sm">${item.price.toFixed(2)}</span>
              <Badge variant={item.changePercent >= 0 ? "default" : "destructive"} className="text-xs">
                {item.changePercent >= 0 ? (
                  <ArrowUpRight className="h-3 w-3 mr-1" />
                ) : (
                  <ArrowDownRight className="h-3 w-3 mr-1" />
                )}
                {Math.abs(item.changePercent).toFixed(2)}%
              </Badge>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
