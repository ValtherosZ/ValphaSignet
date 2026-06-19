import { useQuery } from "@tanstack/react-query"
import { PolarAngleAxis, PolarGrid, Radar, RadarChart } from "recharts"
import { Gauge } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { goApi, isGoApiEnabled, type GoFundamentals } from "@/lib/go-api"

/**
 * Component D — Performance Factors (shadcn UI / Recharts).
 * Renders ROE / Gross Margin / Net Margin as a radar (all %-scaled, comparable
 * on one polar axis), with P/E, EPS, Dividend Yield as stat tiles. Data is
 * routed through the Go gateway (/api/metric) so the Finnhub key stays server-side.
 */
export function PerformanceFactors({ symbol, className }: { symbol: string; className?: string }) {
  const enabled = isGoApiEnabled()
  const q = useQuery<GoFundamentals>({
    queryKey: ["go-metric", symbol],
    queryFn: () => goApi.metric(symbol),
    enabled: enabled && Boolean(symbol),
    staleTime: 15 * 60_000,
    retry: 1,
  })

  // Finnhub reports margins/ROE as already-percent numbers (e.g. 23.4 = 23.4%).
  const radar = q.data
    ? [
        { metric: "ROE", value: round(q.data.roe) },
        { metric: "Gross Margin", value: round(q.data.gross_margin) },
        { metric: "Net Margin", value: round(q.data.net_margin) },
        { metric: "Div Yield", value: round(q.data.dividend_yield * 100) },
      ]
    : []

  const stats = q.data
    ? [
        { label: "P/E", value: q.data.pe ? q.data.pe.toFixed(1) : "—" },
        { label: "EPS", value: q.data.eps ? `$${q.data.eps.toFixed(2)}` : "—" },
        { label: "Beta", value: q.data.beta ? q.data.beta.toFixed(2) : "—" },
      ]
    : []

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Gauge className="h-4 w-4 text-orange-500" />
          Performance Factors · {symbol.toUpperCase()}
        </CardTitle>
        <CardDescription>Recharts radar · fundamentals via Go gateway</CardDescription>
      </CardHeader>
      <CardContent>
        {!enabled ? (
          <div className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
            Set VITE_GO_API_URL to enable.
          </div>
        ) : q.isLoading ? (
          <Skeleton className="h-[220px] w-full rounded-lg" />
        ) : !q.data ? (
          <div className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
            No fundamentals available.
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <ChartContainer config={chartConfig} className="mx-auto aspect-square max-h-[220px] w-full" data-chart-id="perf-radar">
              <RadarChart data={radar}>
                <ChartTooltip content={<ChartTooltipContent />} />
                <PolarGrid stroke="var(--border)" />
                <PolarAngleAxis dataKey="metric" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                <Radar dataKey="value" stroke="var(--color-value)" fill="var(--color-value)" fillOpacity={0.4} />
                <ChartLegend content={<ChartLegendContent />} />
              </RadarChart>
            </ChartContainer>
            <div className="grid grid-cols-3 gap-2">
              {stats.map((s) => (
                <div key={s.label} className="rounded-lg border bg-muted/30 p-2 text-center">
                  <div className="text-[11px] text-muted-foreground">{s.label}</div>
                  <div className="num text-sm font-semibold tabular-nums">{s.value}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

const chartConfig: ChartConfig = {
  value: { label: "Value", color: "var(--primary)" },
}

function round(n: number): number {
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0
}
