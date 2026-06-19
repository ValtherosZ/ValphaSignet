import { useQueries } from "@tanstack/react-query"
import { BarChart3 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { MultiSeriesChart, type MultiSeries } from "@/components/charts/multi-series-chart"
import { cn } from "@/lib/utils"

interface Candle {
  date: string
  close: number
}

const INDICES = [
  { symbol: "SPY", name: "S&P 500" },
  { symbol: "QQQ", name: "Nasdaq 100" },
  { symbol: "DIA", name: "Dow 30" },
]

function isCandle(c: unknown): c is Candle {
  if (typeof c !== "object" || c === null) return false
  const r = c as Record<string, unknown>
  return typeof r.date === "string" && typeof r.close === "number"
}

async function fetchSeries(symbol: string): Promise<{ time: string; value: number }[]> {
  const res = await fetch(`/api/yf/history?symbol=${symbol}&range=6mo&interval=1d`)
  if (!res.ok) return []
  const json: unknown = await res.json()
  if (!Array.isArray(json)) return []
  return json.filter(isCandle).map((c) => ({ time: c.date, value: c.close }))
}

export function MarketOverviewCard({ className }: { className?: string }) {
  const queries = useQueries({
    queries: INDICES.map((i) => ({
      queryKey: ["market-overview", i.symbol, "6mo"],
      queryFn: () => fetchSeries(i.symbol),
      staleTime: 5 * 60_000,
      refetchInterval: 60_000,
      retry: 1,
    })),
  })

  const loading = queries.some((q) => q.isLoading)

  // Drop empty-data series so VChart never creates a series group with zero
  // points (the trigger for the onBind animation crash, GH #1). Stable series
  // set across refetches keeps the chart's animation pipeline safe.
  const series: MultiSeries[] = INDICES.map((i, idx) => ({
    name: i.symbol,
    data: queries[idx].data ?? [],
  })).filter((s) => s.data.length > 0)

  // Period change % (last vs first) per index — matches the normalized chart basis.
  const summary = INDICES.map((i, idx) => {
    const d = queries[idx].data ?? []
    const first = d[0]?.value
    const last = d.at(-1)?.value
    const changePct = first && last != null ? ((last - first) / first) * 100 : 0
    return { ...i, changePct, has: d.length > 0 }
  })

  return (
    <Card className={cn("relative overflow-hidden", className)}>
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-orange-500 via-yellow-400 to-emerald-500" />
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-orange-500" />
          Market Overview
        </CardTitle>
        <CardDescription>Major indices compared — area &amp; line, normalized %, refreshed automatically</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {loading ? (
          <>
            <div className="grid grid-cols-3 gap-3">
              {INDICES.map((i) => (
                <Skeleton key={i.symbol} className="h-12 rounded-lg" />
              ))}
            </div>
            <Skeleton className="h-[220px] rounded-lg" />
            <Skeleton className="h-[200px] rounded-lg" />
          </>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3">
              {summary.map((s, idx) => {
                const dot = ["bg-orange-500", "bg-emerald-500", "bg-yellow-500"][idx % 3]
                return (
                  <div key={s.symbol} className="rounded-lg border p-3 transition-colors hover:bg-accent">
                    <div className="flex items-center gap-1.5">
                      <span className={cn("h-2 w-2 rounded-full", dot)} />
                      <span className="text-xs text-muted-foreground">{s.name}</span>
                    </div>
                    <div className="mt-0.5 text-sm font-semibold">{s.symbol}</div>
                    <div className={`num text-sm font-medium ${s.changePct >= 0 ? "text-emerald-600" : "text-muted-foreground"}`}>
                      {s.has ? `${s.changePct >= 0 ? "+" : ""}${s.changePct.toFixed(2)}%` : "—"}
                    </div>
                  </div>
                )
              })}
            </div>

            <div>
              <div className="mb-2 inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Area</div>
              <MultiSeriesChart series={series} variant="area" normalize height={220} />
            </div>

            <div>
              <div className="mb-2 inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Line</div>
              <MultiSeriesChart series={series} variant="line" normalize height={200} />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
