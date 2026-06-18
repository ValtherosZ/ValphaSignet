import { useMemo } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { TimeSeriesChart } from "@/components/charts/time-series-chart"
import { LineChart } from "@/components/charts/line-chart"

interface RealizedPnlCardProps {
  trades: { closed_at: string; pnl: number }[]
  className?: string
}

interface Point {
  time: string
  value: number
}

const round = (n: number) => Math.round(n * 100) / 100

/**
 * Two views over the user's closed trades:
 *  - Cumulative realized P&L (area chart) — the equity curve
 *  - Per-trade P&L (line chart) — individual trade outcomes
 */
export function RealizedPnlCard({ trades, className }: RealizedPnlCardProps) {
  const { cumulative, perTrade } = useMemo(() => {
    const sorted = [...trades].sort((a, b) => Date.parse(a.closed_at) - Date.parse(b.closed_at))
    let running = 0
    const cumulative: Point[] = []
    const perTrade: Point[] = []
    for (const t of sorted) {
      running += t.pnl
      const time = new Date(t.closed_at).toISOString().slice(0, 10)
      cumulative.push({ time, value: round(running) })
      perTrade.push({ time, value: round(t.pnl) })
    }
    return { cumulative, perTrade }
  }, [trades])

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Realized P&amp;L</CardTitle>
        <CardDescription>Cumulative (area) and per-trade (line) from closed trades</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {cumulative.length ? (
          <>
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Cumulative</p>
              <TimeSeriesChart data={cumulative} color="var(--chart-1)" valuePrefix="$" height={200} />
            </div>
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Per trade</p>
              <LineChart data={perTrade} color="var(--chart-2)" valuePrefix="$" height={160} />
            </div>
          </>
        ) : (
          <div className="py-10 text-center text-sm text-muted-foreground">No closed trades yet.</div>
        )}
      </CardContent>
    </Card>
  )
}
