import { useQueries } from "@tanstack/react-query"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { TimeSeriesChart } from "@/components/charts/time-series-chart"
import { LineChart } from "@/components/charts/line-chart"

interface Point {
  time: string
  value: number
}

interface Candle {
  date: string
  close: number
}

const INDICES = [
  { symbol: "SPY", name: "S&P 500", variant: "area" as const },
  { symbol: "QQQ", name: "Nasdaq 100", variant: "line" as const },
  { symbol: "DIA", name: "Dow 30", variant: "area" as const },
]

function isCandle(c: unknown): c is Candle {
  if (typeof c !== "object" || c === null) return false
  const r = c as Record<string, unknown>
  return typeof r.date === "string" && typeof r.close === "number"
}

async function fetchSeries(symbol: string): Promise<Point[]> {
  const res = await fetch(`/api/yf/history?symbol=${symbol}&range=6mo&interval=1d`)
  if (!res.ok) return []
  const json: unknown = await res.json()
  if (!Array.isArray(json)) return []
  return json.filter(isCandle).map((c) => ({ time: c.date, value: c.close }))
}

export function MarketOverviewCard() {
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

  return (
    <Card>
      <CardHeader>
        <CardTitle>Market Overview</CardTitle>
        <CardDescription>Major indices — area &amp; line, refreshed automatically</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="grid gap-4 md:grid-cols-3">
            {INDICES.map((i) => (
              <Skeleton key={i.symbol} className="h-[190px] rounded-lg" />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {INDICES.map((i, idx) => {
              const series = queries[idx].data ?? []
              const last = series.at(-1)?.value
              const prev = series.at(-2)?.value
              const changePct = last != null && prev ? ((last - prev) / prev) * 100 : 0
              const up = changePct >= 0
              return (
                <div key={i.symbol} className="rounded-lg border p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <div className="text-sm font-medium">{i.name}</div>
                      <div className="text-xs text-muted-foreground">{i.symbol}</div>
                    </div>
                    <span
                      className={`text-xs font-medium ${up ? "text-emerald-600" : "text-red-600"}`}
                    >
                      {up ? "+" : ""}
                      {changePct.toFixed(2)}%
                    </span>
                  </div>
                  <div className="h-[150px]">
                    {i.variant === "line" ? (
                      <LineChart data={series} color="var(--chart-2)" height={150} />
                    ) : (
                      <TimeSeriesChart data={series} color="var(--chart-1)" height={150} />
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
