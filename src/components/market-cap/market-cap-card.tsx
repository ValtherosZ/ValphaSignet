import { useEffect, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { TimeSeriesChart } from "@/components/charts/time-series-chart"
import { useIsClient } from "@/hooks/use-is-client"
import { isMarketOpen } from "@/lib/market-hours"

interface MarketCapCardProps {
  symbol?: string
  className?: string
}

interface Point {
  time: string
  value: number
}

const MAX_POINTS = 100
const SEED_POINTS = 80

interface ProfileBits {
  mktCap: number | null
  price: number | null
}

function isCandle(c: unknown): c is { date: string; close: number } {
  if (typeof c !== "object" || c === null) return false
  const r = c as Record<string, unknown>
  return typeof r.date === "string" && typeof r.close === "number"
}

function formatClock(value: string | number): string {
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleTimeString(undefined, { hour12: false })
}

/** Compact market-cap formatting: $3.41T / $2.90B / $150.20M. */
function formatMarketCap(v: number): string {
  const abs = Math.abs(v)
  if (abs >= 1e12) return `$${(v / 1e12).toFixed(2)}T`
  if (abs >= 1e9) return `$${(v / 1e9).toFixed(2)}B`
  if (abs >= 1e6) return `$${(v / 1e6).toFixed(2)}M`
  if (abs >= 1e3) return `$${(v / 1e3).toFixed(1)}K`
  return `$${v.toFixed(2)}`
}

export function MarketCapCard({ symbol = "AAPL", className }: MarketCapCardProps) {
  const isClient = useIsClient()

  // Current market cap + price (anchors the price→marketCap factor).
  const profileQ = useQuery<ProfileBits>({
    queryKey: ["mcap-profile", symbol],
    queryFn: async () => {
      const res = await fetch(`/api/fmp/profile?symbol=${encodeURIComponent(symbol)}`)
      if (!res.ok) return { mktCap: null, price: null }
      const j = (await res.json()) as {
        profile?: { mktCap?: number | null; marketCap?: number | null; price?: number | null }
      } | null
      const p = j?.profile
      return { mktCap: p?.mktCap ?? p?.marketCap ?? null, price: p?.price ?? null }
    },
    staleTime: 5 * 60_000,
    retry: 1,
  })

  // Intraday price history (initial seed).
  const historyQ = useQuery<{ time: string; price: number }[]>({
    queryKey: ["mcap-history", symbol, "1d", "5m"],
    queryFn: async () => {
      const res = await fetch(`/api/yf/history?symbol=${encodeURIComponent(symbol)}&range=1d&interval=5m`)
      if (!res.ok) return []
      const j: unknown = await res.json()
      if (!Array.isArray(j)) return []
      return j.filter(isCandle).map((c) => ({ time: formatClock(c.date), price: c.close }))
    },
    staleTime: 60_000,
    retry: 1,
  })

  // Live price (polls while the market is open).
  const quoteQ = useQuery<number | null>({
    queryKey: ["mcap-quote", symbol],
    queryFn: async () => {
      const res = await fetch(`/api/finnhub/quote?symbol=${encodeURIComponent(symbol)}`)
      if (!res.ok) return null
      const j = (await res.json()) as { price?: number | null }
      return typeof j.price === "number" ? j.price : null
    },
    refetchInterval: () => (isMarketOpen() ? 5000 : false),
    staleTime: 4000,
    retry: 1,
  })

  // factor ≈ shares outstanding (mktCap / price); marketCap(t) = price(t) × factor.
  const factor = useMemo(() => {
    const mktCap = profileQ.data?.mktCap
    const anchor = profileQ.data?.price ?? historyQ.data?.at(-1)?.price
    return mktCap && anchor ? mktCap / anchor : 1
  }, [profileQ.data, historyQ.data])

  const profileSettled = profileQ.isSuccess || profileQ.isError
  const [buffer, setBuffer] = useState<Point[]>([])

  // Seed buffer from intraday history once the factor is anchored.
  useEffect(() => {
    if (!profileSettled) return
    const history = historyQ.data
    if (!history?.length) return
    setBuffer((prev) =>
      prev.length
        ? prev
        : history.slice(-SEED_POINTS).map((p) => ({ time: p.time, value: p.price * factor })),
    )
  }, [profileSettled, historyQ.data, factor])

  // Merge live ticks: append marketCap (price × factor), cap at MAX_POINTS.
  useEffect(() => {
    if (!profileSettled || typeof quoteQ.data !== "number") return
    const value = quoteQ.data * factor
    const time = formatClock(Date.now())
    setBuffer((prev) => {
      const next = prev.length >= MAX_POINTS ? prev.slice(prev.length - (MAX_POINTS - 1)) : prev.slice()
      next.push({ time, value })
      return next
    })
  }, [quoteQ.data, factor, profileSettled])

  const loading = !isClient || profileQ.isLoading || historyQ.isLoading
  const latest = buffer.at(-1)?.value ?? null

  return (
    <Card className={className}>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              Real-time Market Cap
              <Badge variant="secondary" className="gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                Live
              </Badge>
            </CardTitle>
            <CardDescription>{symbol.toUpperCase()} · streamed via Finnhub</CardDescription>
          </div>
          <div className="num text-right text-xl font-bold tabular-nums">
            {latest != null ? formatMarketCap(latest) : "—"}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-[240px] w-full rounded-lg" />
        ) : buffer.length < 2 ? (
          <div className="flex h-[240px] items-center justify-center text-sm text-muted-foreground animate-pulse">
            Waiting for live ticks…
          </div>
        ) : (
          <TimeSeriesChart data={buffer} color="var(--chart-1)" formatY={formatMarketCap} height={240} />
        )}
      </CardContent>
    </Card>
  )
}
