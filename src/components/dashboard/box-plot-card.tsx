import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { BoxIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { BoxPlotChart } from "@/components/charts/box-plot-chart"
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

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q
  const base = Math.floor(pos)
  const rest = pos - base
  return sorted[base + 1] !== undefined ? sorted[base] + rest * (sorted[base + 1] - sorted[base]) : sorted[base]
}

export function BoxPlotCard({ className }: { className?: string }) {
  const { data: candles, isLoading } = useQuery<Candle[]>({
    queryKey: ["boxplot", "SPY", "1y"],
    queryFn: async () => {
      const res = await fetch("/api/yf/history?symbol=SPY&range=1y&interval=1d")
      if (!res.ok) return []
      const j: unknown = await res.json()
      if (!Array.isArray(j)) return []
      return j.filter(isCandle)
    },
    staleTime: 15 * 60_000,
    retry: 1,
  })

  const boxData = useMemo(() => {
    const closes = candles ?? []
    if (!closes.length) return []
    const months = new Map<string, number[]>()
    for (const c of closes) {
      const m = c.date.slice(0, 7)
      const arr = months.get(m)
      if (arr) arr.push(c.close)
      else months.set(m, [c.close])
    }
    return Array.from(months.entries()).map(([m, vals]) => {
      const sorted = [...vals].sort((a, b) => a - b)
      return { x: m, min: sorted[0], q1: quantile(sorted, 0.25), median: quantile(sorted, 0.5), q3: quantile(sorted, 0.75), max: sorted[sorted.length - 1] }
    })
  }, [candles])

  return (
    <Card className={cn("relative overflow-hidden", className)}>
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-orange-500 via-yellow-400 to-emerald-500" />
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <BoxIcon className="h-4 w-4 text-orange-500" /> Price Distribution
        </CardTitle>
        <CardDescription>SPY monthly price ranges (box plot)</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-[240px] rounded-lg" />
        ) : (
          <BoxPlotChart data={boxData} height={240} />
        )}
      </CardContent>
    </Card>
  )
}
