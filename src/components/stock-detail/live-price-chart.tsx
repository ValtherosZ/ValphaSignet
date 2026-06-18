import { useEffect, useMemo, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { TimeSeriesChart } from "@/components/charts/time-series-chart"
import { LineChart } from "@/components/charts/line-chart"

interface LiveQuote {
  price: number | null
  change: number | null
  changePercent: number | null
}

interface Point {
  time: number // ms timestamp
  value: number
}

const POLL_MS = 5_000
const MAX_POINTS = 24 // ~2 minutes at 5s

function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour12: false })
}

/** Smoothly animates a numeric value (e.g. a price) from its previous value. */
function CountUp({ value, prefix = "$", decimals = 2 }: { value: number; prefix?: string; decimals?: number }) {
  const [display, setDisplay] = useState(value)
  const fromRef = useRef(value)

  useEffect(() => {
    const from = fromRef.current
    const to = value
    if (from === to) return
    const start = performance.now()
    const duration = 400
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplay(from + (to - from) * eased)
      if (t < 1) {
        raf = requestAnimationFrame(tick)
      } else {
        fromRef.current = to
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])

  return (
    <>
      {prefix}
      {display.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
    </>
  )
}

export function LivePriceChart({ symbol }: { symbol: string }) {
  const [buffer, setBuffer] = useState<Point[]>([])

  const query = useQuery<LiveQuote>({
    queryKey: ["live-price", symbol],
    queryFn: async () => {
      const res = await fetch(`/api/finnhub/quote?symbol=${encodeURIComponent(symbol)}`)
      if (!res.ok) return { price: null, change: null, changePercent: null }
      return (await res.json()) as LiveQuote
    },
    refetchInterval: POLL_MS,
    staleTime: POLL_MS - 1000,
    retry: 1,
  })

  // Append a fresh point on each successful poll; keep a rolling window.
  useEffect(() => {
    const price = query.data?.price
    if (typeof price !== "number") return
    const now = Date.now()
    setBuffer((prev) => {
      const next = prev.length >= MAX_POINTS ? prev.slice(prev.length - MAX_POINTS + 1) : prev.slice()
      next.push({ time: now, value: price })
      return next
    })
  }, [query.data])

  const price = query.data?.price ?? null
  const changePercent = query.data?.changePercent ?? null

  // Pre-format the x-axis as wall-clock time (band axis shows the string as-is).
  const chartData = useMemo(
    () => buffer.map((p) => ({ time: formatTime(p.time), value: p.value })),
    [buffer],
  )

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </span>
              Live Price — {symbol.toUpperCase()}
            </CardTitle>
            <CardDescription>Streaming from Finnhub · updates every 5s</CardDescription>
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold tabular-nums">
              {price != null ? <CountUp value={price} /> : "—"}
            </div>
            {changePercent != null && (
              <div className={`text-sm font-medium ${changePercent >= 0 ? "text-emerald-600" : "text-muted-foreground"}`}>
                {changePercent >= 0 ? "+" : ""}
                {changePercent.toFixed(2)}%
              </div>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {chartData.length < 2 ? (
          <div className="flex h-[120px] items-center justify-center text-sm text-muted-foreground animate-pulse">
            Waiting for live ticks…
          </div>
        ) : (
          <>
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Area</p>
              <TimeSeriesChart data={chartData} color="var(--chart-1)" valuePrefix="$" height={140} />
            </div>
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Line</p>
              <LineChart data={chartData} color="var(--chart-2)" valuePrefix="$" height={120} />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
