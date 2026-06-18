import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { TrendingUp, BarChart3 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { LineChart } from "@/components/charts/line-chart"
import { BarChart } from "@/components/charts/bar-chart"
import { cn } from "@/lib/utils"

interface Candle {
  date: string
  close: number
}

function isCandle(c: unknown): c is Candle {
  if (typeof c !== "object" || c === null) return false
  const r = c as Record<string, unknown>
  return typeof r.date === "string" && typeof r.close === "number"
}

const SYMBOL = "SPY"
const pct = (v: number) => `${v.toFixed(1)}%`

/**
 * Performant analytics section: cumulative return (line) + monthly returns (bar)
 * for a benchmark (SPY, 1Y). One fetch, memoized transforms; charts are canvas
 * (VChart) so they stay light even with a year of daily points.
 */
export function PerformanceSection({ className }: { className?: string }) {
  const { data, isLoading } = useQuery<{ time: string; value: number }[]>({
    queryKey: ["performance", SYMBOL, "1y"],
    queryFn: async () => {
      const res = await fetch(`/api/yf/history?symbol=${SYMBOL}&range=1y&interval=1d`)
      if (!res.ok) return []
      const j: unknown = await res.json()
      if (!Array.isArray(j)) return []
      return j.filter(isCandle).map((c) => ({ time: c.date, value: c.close }))
    },
    staleTime: 15 * 60_000,
    retry: 1,
  })

  // One memoized pass -> cumulative series + per-month returns.
  const { cumulative, monthly } = useMemo(() => {
    const closes = data ?? []
    if (!closes.length) return { cumulative: [] as { time: string; value: number }[], monthly: [] as { label: string; value: number }[] }

    const first = closes[0].value
    const cumulative = closes.map((c) => ({ time: c.time, value: ((c.value - first) / first) * 100 }))

    const months = new Map<string, { first: number; last: number }>()
    for (const c of closes) {
      const key = c.time.slice(0, 7) // YYYY-MM
      const cur = months.get(key)
      if (!cur) months.set(key, { first: c.value, last: c.value })
      else cur.last = c.value
    }
    const monthly: { label: string; value: number }[] = []
    for (const [key, { first: f, last }] of months) {
      monthly.push({ label: key, value: f ? ((last - f) / f) * 100 : 0 })
    }
    return { cumulative, monthly }
  }, [data])

  return (
    <Card className={cn("relative overflow-hidden", className)}>
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-orange-500 via-yellow-400 to-emerald-500" />
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-orange-500" />
          Performance
        </CardTitle>
        <CardDescription>{SYMBOL} benchmark — cumulative return (line) and monthly returns (bar)</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 md:grid-cols-2">
        {isLoading ? (
          <>
            <Skeleton className="h-[200px] rounded-lg" />
            <Skeleton className="h-[200px] rounded-lg" />
          </>
        ) : (
          <>
            <div>
              <div className="mb-2 inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <TrendingUp className="mr-1 h-3 w-3" /> Cumulative
              </div>
              <LineChart data={cumulative} color="var(--chart-1)" formatY={pct} height={200} />
            </div>
            <div>
              <div className="mb-2 inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <BarChart3 className="mr-1 h-3 w-3" /> Monthly
              </div>
              <BarChart data={monthly} signed valueSuffix="%" height={200} />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
