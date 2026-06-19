import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { BarChart3 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { goApi, isGoApiEnabled, type GoCandleSeries, type GoFundamentals } from "@/lib/go-api"

const DAYS = 90

/**
 * Component E — Market Cap Trend (shadcn UI / Recharts AreaChart).
 *
 * Finnhub has no historical market-cap series, so we derive it from price
 * history: shares_outstanding = current_market_cap / latest_close, then
 * market_cap[i] = close[i] * shares_outstanding. This yields a growth trend
 * that moves 1:1 with price — exactly what an "asset growth" panel needs.
 *
 * Gradient fill is bound to the design token var(--primary) so it matches the
 * ValphaSignet accent under dark/light themes.
 */
export function MarketCapTrend({ symbol, className }: { symbol: string; className?: string }) {
  const enabled = isGoApiEnabled()

  const candleQ = useQuery<GoCandleSeries>({
    queryKey: ["go-candle", symbol, "D", `${DAYS}d`],
    queryFn: () => goApi.candle(symbol, { resolution: "D", days: DAYS }),
    enabled: enabled && Boolean(symbol),
    staleTime: 5 * 60_000,
    retry: 1,
  })
  const metricQ = useQuery<GoFundamentals>({
    queryKey: ["go-metric", symbol],
    queryFn: () => goApi.metric(symbol),
    enabled: enabled && Boolean(symbol),
    staleTime: 15 * 60_000,
    retry: 1,
  })

  const data = useMemo(() => {
    const c = candleQ.data
    const m = metricQ.data
    if (!c?.close?.length || !m?.market_cap) return []
    const lastClose = c.close[c.close.length - 1]
    if (!lastClose) return []
    const shares = m.market_cap / lastClose // implied shares outstanding
    return c.close
      .map((close, i) => ({
        time: c.time[i] * 1000,
        marketCap: Math.round(close * shares),
      }))
      .filter((p) => typeof p.time === "number")
  }, [candleQ.data, metricQ.data])

  const loading = candleQ.isLoading || metricQ.isLoading
  const latest = data.at(-1)?.marketCap ?? null

  return (
    <Card className={className}>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4 text-orange-500" />
              Market Cap Trend · {symbol.toUpperCase()}
            </CardTitle>
            <CardDescription>Recharts area · derived {DAYS}-day growth via Go gateway</CardDescription>
          </div>
          {latest != null && (
            <div className="num text-sm font-semibold tabular-nums">{formatCompact(latest)}</div>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {!enabled ? (
          <div className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
            Set VITE_GO_API_URL to enable.
          </div>
        ) : loading ? (
          <Skeleton className="h-[220px] w-full rounded-lg" />
        ) : data.length < 2 ? (
          <div className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
            No market-cap data.
          </div>
        ) : (
          <ChartContainer config={chartConfig} className="h-[220px] w-full" data-chart-id="mcap-area">
            <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="mcapFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.8} />
                  <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="4 4" stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="time"
                tickFormatter={axisDate}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                minTickGap={32}
              />
              <YAxis
                tickFormatter={(v) => formatCompact(Number(v))}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <ChartTooltip content={<ChartTooltipContent nameKey="marketCap" />} />
              <Area
                type="monotone"
                dataKey="marketCap"
                stroke="var(--primary)"
                strokeWidth={2}
                fill="url(#mcapFill)"
              />
            </AreaChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}

const chartConfig: ChartConfig = {
  marketCap: { label: "Market Cap", color: "var(--primary)" },
}

function formatCompact(v: number): string {
  if (!Number.isFinite(v)) return "—"
  const abs = Math.abs(v)
  if (abs >= 1e12) return `$${(v / 1e12).toFixed(2)}T`
  if (abs >= 1e9) return `$${(v / 1e9).toFixed(2)}B`
  if (abs >= 1e6) return `$${(v / 1e6).toFixed(1)}M`
  return `$${v.toLocaleString()}`
}

function axisDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "2-digit" })
}
