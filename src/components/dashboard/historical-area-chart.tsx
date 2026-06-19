import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { VChart } from "@visactor/react-vchart"
import { TrendingUp } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useThemeVars, resolveColorToken, extractVarNames } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"
import { goApi, isGoApiEnabled, type GoCandleSeries } from "@/lib/go-api"
import {
  LAYOUT,
  buildAxes,
  buildCrosshair,
  buildTooltip,
  gradientAreaMark,
  lineMark,
  formatFullDate,
  formatValue,
  asSpec,
  type Datum,
} from "@/components/charts/vchart-spec"

/**
 * Component C — Historical Data (VisActor VChart).
 * 30-day daily closing-price area chart requested through the Go gateway.
 * Declarative `type: "area"` spec tuned for dark mode: faded grid, dashed
 * crosshair (x+y), gradient area fill, and a dimension tooltip.
 */
export function HistoricalAreaChart({ symbol, className }: { symbol: string; className?: string }) {
  const enabled = isGoApiEnabled()

  const q = useQuery<GoCandleSeries>({
    queryKey: ["go-candle", symbol, "D", "30d"],
    queryFn: () => goApi.candle(symbol, { resolution: "D", days: 30 }),
    enabled: enabled && Boolean(symbol),
    staleTime: 5 * 60_000,
    retry: 1,
  })

  const color = "var(--chart-1)"
  const varNames = useMemo(
    () => ["--muted-foreground", "--border", ...extractVarNames(color)],
    [],
  )
  const vars = useThemeVars(varNames)
  const main = resolveColorToken(color, vars) || "#f97316"
  const muted = resolveColorToken("var(--muted-foreground)", vars) || "#94a3b8"
  const border = resolveColorToken("var(--border)", vars) || "#1e293b"

  const data = useMemo(() => {
    const s = q.data
    if (!s?.close?.length) return []
    return s.close
      .map((value, i) => ({ time: s.time[i] * 1000, value })) // ms epoch for VChart
      .filter((p) => typeof p.time === "number")
  }, [q.data])

  const spec = useMemo(
    () =>
      asSpec({
        type: "area",
        data: { values: data },
        xField: "time",
        yField: "value",
        ...LAYOUT.compact,
        background: "transparent",
        area: gradientAreaMark(main, 0.4),
        line: lineMark(main, 2),
        point: { style: { visible: false } },
        axes: buildAxes({ muted, border }, { valuePrefix: "$", scale: true }),
        crosshair: buildCrosshair(muted, true, true),
        tooltip: buildTooltip(
          (d: Datum) => formatFullDate(d.time),
          (d: Datum) => formatValue(d.value, "$"),
          "Close",
        ),
      }),
    [data, main, muted, border],
  )

  const last = data.at(-1)?.value ?? null
  const first = data[0]?.value ?? null
  const change = last != null && first != null ? last - first : null
  const up = (change ?? 0) >= 0

  return (
    <Card className={className}>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-orange-500" />
              30-Day Price History · {symbol.toUpperCase()}
            </CardTitle>
            <CardDescription>VisActor VChart · daily close via Go gateway</CardDescription>
          </div>
          {change != null && (
            <div className={cn("text-sm font-semibold tabular-nums", up ? "text-emerald-500" : "text-red-500")}>
              {up ? "+" : ""}
              {change.toFixed(2)} ({first ? ((change / first) * 100).toFixed(2) : "0"}%)
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {!enabled ? (
          <div className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
            Set VITE_GO_API_URL to enable.
          </div>
        ) : q.isLoading ? (
          <Skeleton className="h-[220px] w-full rounded-lg" />
        ) : data.length < 2 ? (
          <div className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
            No historical data.
          </div>
        ) : (
          <div className="h-[220px] w-full">
            <VChart spec={spec} />
          </div>
        )}
      </CardContent>
    </Card>
  )
}
