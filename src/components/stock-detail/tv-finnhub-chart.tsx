import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Activity } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { LightweightChart } from "@/components/charts/lightweight-chart"
import { useIsClient } from "@/hooks/use-is-client"
import { isMarketOpen } from "@/lib/market-hours"

interface Point {
  time: number // UNIX seconds (lightweight-charts intraday format)
  value: number
}

const MAX = 200

function toUnix(dateStr: string): number {
  return Math.floor(new Date(dateStr).getTime() / 1000)
}

function isCandle(c: unknown): c is { date: string; close: number } {
  if (typeof c !== "object" || c === null) return false
  const r = c as Record<string, unknown>
  return typeof r.date === "string" && typeof r.close === "number"
}

/**
 * TradingView Lightweight Charts powered by Finnhub data.
 * Seeds from intraday history, then streams live Finnhub quotes (5s poll).
 * Showcases the lightweight-charts library alongside the VChart charts.
 */
export function TvFinnhubChart({ symbol, className }: { symbol: string; className?: string }) {
  const isClient = useIsClient()
  const [buffer, setBuffer] = useState<Point[]>([])

  const historyQ = useQuery<{ time: number; value: number }[]>({
    queryKey: ["tv-finnhub", symbol, "1d", "5m"],
    queryFn: async () => {
      const res = await fetch(`/api/yf/history?symbol=${symbol}&range=1d&interval=5m`)
      if (!res.ok) return []
      const j: unknown = await res.json()
      if (!Array.isArray(j)) return []
      return j.filter(isCandle).map((c) => ({ time: toUnix(c.date), value: c.close }))
    },
    staleTime: 5 * 60_000,
    retry: 1,
  })

  const quoteQ = useQuery<number | null>({
    queryKey: ["tv-finnhub-quote", symbol],
    queryFn: async () => {
      const res = await fetch(`/api/finnhub/quote?symbol=${symbol}`)
      if (!res.ok) return null
      const j = (await res.json()) as { price?: number }
      return typeof j.price === "number" ? j.price : null
    },
    refetchInterval: () => (isMarketOpen() ? 5000 : false),
    staleTime: 4000,
    retry: 1,
  })

  // Seed from intraday history.
  useEffect(() => {
    if (!historyQ.data?.length) return
    setBuffer((prev) =>
      prev.length ? prev : historyQ.data!.slice(-100).map((p) => ({ time: p.time, value: p.value })),
    )
  }, [historyQ.data])

  // Append live Finnhub quote (avoid duplicate timestamps).
  useEffect(() => {
    if (typeof quoteQ.data !== "number") return
    const point: Point = { time: Math.floor(Date.now() / 1000), value: quoteQ.data }
    setBuffer((prev) => {
      if (prev.length && prev[prev.length - 1].time === point.time) {
        const next = prev.slice()
        next[next.length - 1] = point
        return next
      }
      const next = prev.length >= MAX ? prev.slice(prev.length - MAX + 1) : prev.slice()
      next.push(point)
      return next
    })
  }, [quoteQ.data])

  const loading = !isClient || historyQ.isLoading
  const latest = buffer.at(-1)?.value ?? null

  return (
    <Card className={className}>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-orange-500" />
              {symbol.toUpperCase()} · TradingView + Finnhub
            </CardTitle>
            <CardDescription>Lightweight Charts engine, live via Finnhub (5s)</CardDescription>
          </div>
          <div className="text-right">
            <div className="num text-xl font-bold tabular-nums">
              {latest != null ? `$${latest.toFixed(2)}` : "—"}
            </div>
            <Badge variant="secondary" className="mt-1 gap-1.5">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              Live
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-[260px] w-full rounded-lg" />
        ) : buffer.length < 2 ? (
          <div className="flex h-[260px] items-center justify-center text-sm text-muted-foreground animate-pulse">
            Waiting for live ticks…
          </div>
        ) : (
          <LightweightChart data={buffer} type="area" color="#f97316" height={260} />
        )}
      </CardContent>
    </Card>
  )
}
