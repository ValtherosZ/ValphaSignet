import { useQuery } from "@tanstack/react-query"
import { Skeleton } from "@/components/ui/skeleton"
import { TimeSeriesChart } from "./time-series-chart"

interface Point {
  time: string
  value: number
}

interface DashboardChartProps {
  /** Ticker to plot. Defaults to SPY (S&P 500) for a "market" chart. */
  symbol?: string
  /** Yahoo range key, e.g. "1y". */
  range?: string
  height?: number | string
  className?: string
}

function isCandle(c: unknown): c is { date: string; close: number } {
  if (typeof c !== "object" || c === null) return false
  const row = c as Record<string, unknown>
  return typeof row.date === "string" && typeof row.close === "number"
}

export function DashboardChart({ symbol = "SPY", range = "1y", height = 400, className }: DashboardChartProps) {
  const { data, isLoading } = useQuery<Point[]>({
    queryKey: ["dashboard-chart", symbol, range],
    queryFn: async () => {
      const res = await fetch(`/api/yf/history?symbol=${symbol}&range=${range}&interval=1d`)
      if (!res.ok) return []
      const json: unknown = await res.json()
      if (!Array.isArray(json)) return []
      return json.filter(isCandle).map((c) => ({ time: c.date, value: c.close }))
    },
    staleTime: 5 * 60_000,
    retry: 1,
  })

  if (isLoading) {
    return <Skeleton className={className} style={{ height }} />
  }

  return (
    <TimeSeriesChart
      data={data ?? []}
      color="var(--chart-1)"
      valuePrefix="$"
      height={height}
      className={className}
    />
  )
}
