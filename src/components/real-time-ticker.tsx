import { useEffect, useState, useRef } from "react"
import { Badge } from "@/components/ui/badge"
import { ArrowUpRight, ArrowDownRight, Wifi, WifiOff, Loader2 } from "lucide-react"
import { unifiedMarketDataAPI } from "@/lib/api/unified-market-data"
import { useRealTimeUpdates } from "@/hooks/use-market-data"

interface TickerProps {
  symbols: string[]
}

interface TickerItem {
  symbol: string
  price: number
  change: number
  changePercent: number
  previousPrice: number
}

export function RealTimeTicker({ symbols }: TickerProps) {
  const [tickerData, setTickerData] = useState<TickerItem[]>([])
  const { prices, connected, error: wsError } = useRealTimeUpdates(symbols)
  const initializedRef = useRef(false)

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true

    const initialData = symbols.map((symbol) => {
      const demoQuote = unifiedMarketDataAPI.getDemoQuote(symbol)
      return {
        symbol,
        price: demoQuote.price,
        change: demoQuote.change,
        changePercent: demoQuote.changePercent,
        previousPrice: demoQuote.price,
      }
    })
    setTickerData(initialData)

    unifiedMarketDataAPI.getMultipleQuotes(symbols).then((quotes) => {
      if (quotes.length > 0) {
        setTickerData((prev) =>
          prev.map((item) => {
            const q = quotes.find((q) => q.symbol === item.symbol)
            return q ? { ...item, price: q.price, change: q.change, changePercent: q.changePercent } : item
          }),
        )
      }
    })
  }, [])

  useEffect(() => {
    if (Object.keys(prices).length === 0) return
    setTickerData((prev) =>
      prev.map((item) => {
        const update = prices[item.symbol]
        if (!update) return item
        return {
          ...item,
          previousPrice: item.price,
          price: update.price,
          change: update.price - (item.previousPrice || item.price),
          changePercent: item.previousPrice ? ((update.price - item.previousPrice) / item.previousPrice) * 100 : item.changePercent,
        }
      }),
    )
  }, [prices])

  const isReconnecting = wsError === "Reconnecting..."

  return (
    <div className="bg-muted/50 border-y py-2">
      <div className="flex items-center gap-4 px-4">
        <div className="flex items-center gap-2">
          {connected ? (
            <Wifi className="h-4 w-4 text-green-500" />
          ) : isReconnecting ? (
            <Loader2 className="h-4 w-4 text-yellow-500 animate-spin" />
          ) : (
            <WifiOff className="h-4 w-4 text-yellow-500" />
          )}
          <span className="text-sm font-medium">
            {connected ? "Live" : isReconnecting ? "Connecting..." : "Demo"}
          </span>
          {connected && <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />}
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
