"use client"

import { useEffect, useState, useCallback, useRef } from "react"
import { Badge } from "@/components/ui/badge"
import { ArrowUpRight, ArrowDownRight, Wifi, WifiOff, AlertTriangle } from "lucide-react"
import { useRealTimeUpdates } from "@/hooks/use-market-data"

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
  const { updates, connected, error } = useRealTimeUpdates(symbols)
  const [tickerData, setTickerData] = useState<TickerItem[]>([])
  const intervalRef = useRef<NodeJS.Timeout | null>(null)
  const symbolsRef = useRef<string[]>([])

  // Initialize ticker data when symbols change
  const initializeTickerData = useCallback((symbolsToInit: string[]) => {
    const initialData = symbolsToInit.map((symbol) => ({
      symbol,
      price: Math.random() * 200 + 50,
      change: (Math.random() - 0.5) * 10,
      changePercent: (Math.random() - 0.5) * 5,
    }))
    setTickerData(initialData)
  }, [])

  // Update ticker data with real-time updates or simulate updates
  const updateTickerData = useCallback(() => {
    setTickerData((prev) =>
      prev.map((item) => {
        const update = updates[item.symbol]
        if (update && connected) {
          return { ...item, price: update.price }
        }
        // Simulate price movement for demo mode
        return {
          ...item,
          price: Math.max(0.01, item.price + (Math.random() - 0.5) * 2),
          change: item.change + (Math.random() - 0.5) * 0.5,
          changePercent: item.changePercent + (Math.random() - 0.5) * 0.2,
        }
      }),
    )
  }, [updates, connected])

  useEffect(() => {
    const symbolsString = symbols.join(",")
    const currentSymbolsString = symbolsRef.current.join(",")

    // Only initialize if symbols actually changed
    if (symbols.length > 0 && symbolsString !== currentSymbolsString) {
      symbolsRef.current = symbols
      initializeTickerData(symbols)

      // Clear existing interval
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }

      // Set up new interval for updates (both real-time and demo)
      intervalRef.current = setInterval(updateTickerData, 3000)
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }
  }, [symbols, initializeTickerData, updateTickerData])

  // Update with real-time data when available
  useEffect(() => {
    if (Object.keys(updates).length > 0 && connected) {
      setTickerData((prev) =>
        prev.map((item) => {
          const update = updates[item.symbol]
          return update ? { ...item, price: update.price } : item
        }),
      )
    }
  }, [updates, connected])

  const getStatusInfo = () => {
    if (error && error.includes("multiple attempts")) {
      return { icon: AlertTriangle, text: "Connection Failed", color: "text-orange-500" }
    }
    if (error) {
      return { icon: WifiOff, text: "Demo Mode", color: "text-yellow-500" }
    }
    if (connected) {
      return { icon: Wifi, text: "Live", color: "text-green-500" }
    }
    return { icon: WifiOff, text: "Demo", color: "text-yellow-500" }
  }

  const statusInfo = getStatusInfo()
  const StatusIcon = statusInfo.icon

  return (
    <div className="bg-muted/50 border-y py-2">
      <div className="flex items-center gap-4 px-4">
        <div className="flex items-center gap-2">
          <StatusIcon className={`h-4 w-4 ${statusInfo.color}`} />
          <span className="text-sm font-medium">{statusInfo.text}</span>
          {error && error.includes("API key") && (
            <span className="text-xs text-muted-foreground" title="Configure API keys for live data">
              (No API Key)
            </span>
          )}
        </div>

        <div className="flex gap-6 overflow-x-auto">
          {tickerData.map((item) => (
            <div key={item.symbol} className="flex items-center gap-2 whitespace-nowrap">
              <span className="font-medium">{item.symbol}</span>
              <span className="text-sm">${item.price.toFixed(2)}</span>
              <Badge variant={item.change >= 0 ? "default" : "destructive"} className="text-xs">
                {item.change >= 0 ? (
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
