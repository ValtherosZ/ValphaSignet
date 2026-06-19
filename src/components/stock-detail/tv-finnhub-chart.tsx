import { useEffect, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Activity } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { LightweightChart, type LightweightChartHandle } from "@/components/charts/lightweight-chart"
import { useIsClient } from "@/hooks/use-is-client"
import { useFinnhubSocket } from "@/hooks/use-finnhub-socket"
import { goApi, isGoApiEnabled, type GoCandleSeries, type GoTrade } from "@/lib/go-api"

/**
 * Component B — Real-time Price Chart (TradingView Lightweight Charts).
 *
 * Seeds intraday history from the Go gateway (/api/candle), then streams live
 * ticks through the Go WebSocket proxy (/ws) and paints them with series.update()
 * — bypassing React's render cycle for smooth, real-time updates.
 *
 * Cleanup is strict: the hook unsubscribes the symbol (and the shared socket
 * closes itself when it has no subscribers); the chart wrapper runs chart.remove()
 * on unmount/symbol change.
 */
export function TvFinnhubChart({ symbol, className }: { symbol: string; className?: string }) {
  const isClient = useIsClient()
  const enabled = isGoApiEnabled()
  const chartRef = useRef<LightweightChartHandle>(null)
  const lastTimeRef = useRef<number>(0)
  const [latest, setLatest] = useState<number | null>(null)

  // Seed intraday 5-min history from the Go gateway.
  const historyQ = useQuery<GoCandleSeries>({
    queryKey: ["go-candle", symbol, "5", "1d"],
    queryFn: () => goApi.candle(symbol, { resolution: "5", days: 1 }),
    enabled: enabled,
    staleTime: 60_000,
    retry: 1,
  })

  // Push the seed into the series once (as UNIX-seconds points).
  useEffect(() => {
    const series = historyQ.data
    if (!series || !series.close?.length) return
    const points = series.close
      .map((value, i) => ({ time: series.time[i], value }))
      .filter((p) => typeof p.time === "number")
    if (!points.length) return
    chartRef.current?.setData(points)
    lastTimeRef.current = points[points.length - 1].time
  }, [historyQ.data])

  // Stream live ticks -> series.update() (monotonic, floored to the second).
  const status = useFinnhubSocket(enabled ? symbol : null, (trades: GoTrade[]) => {
    const tick = trades[trades.length - 1]
    if (typeof tick?.p !== "number") return
    const time = Math.floor(tick.t / 1000)
    if (time < lastTimeRef.current) return // guard against out-of-order ticks
    lastTimeRef.current = time
    chartRef.current?.update(time, tick.p)
    setLatest(tick.p)
  })

  const loading = !isClient || (enabled && historyQ.isLoading)
  const live = status === "open"

  return (
    <Card className={className}>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-orange-500" />
              {symbol.toUpperCase()} · TradingView + Go Gateway
            </CardTitle>
            <CardDescription>Lightweight Charts, live via Go WebSocket proxy</CardDescription>
          </div>
          <div className="text-right">
            <div className="num text-xl font-bold tabular-nums">
              {latest != null ? `$${latest.toFixed(2)}` : "—"}
            </div>
            <Badge variant="secondary" className="mt-1 gap-1.5">
              <span className="relative flex h-2 w-2">
                {live && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                )}
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    live ? "bg-emerald-500" : status === "connecting" ? "bg-amber-500" : "bg-slate-500"
                  }`}
                />
              </span>
              {enabled ? (live ? "Live" : status === "connecting" ? "Connecting" : "Idle") : "Go API off"}
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {!enabled ? (
          <div className="flex h-[260px] items-center justify-center text-sm text-muted-foreground">
            Set VITE_GO_API_URL to enable the live chart.
          </div>
        ) : loading ? (
          <Skeleton className="h-[260px] w-full rounded-lg" />
        ) : (
          <LightweightChart ref={chartRef} type="area" color="#f97316" height={260} />
        )}
      </CardContent>
    </Card>
  )
}
