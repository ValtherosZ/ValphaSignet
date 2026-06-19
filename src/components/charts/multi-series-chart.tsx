import { useMemo } from "react"
import { VChart } from "@visactor/react-vchart"
import { useThemeVars, resolveColorToken } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"
import {
  LAYOUT,
  buildAxes,
  buildCrosshair,
  asSpec,
  ANIMATION,
  type AxisTheme,
} from "./vchart-spec"

export interface MultiSeries {
  name: string
  data: { time: string | number; value: number }[]
}

interface MultiSeriesChartProps {
  series: MultiSeries[]
  variant?: "area" | "line"
  /** Normalize each series to % change from its first value (compare on one axis). */
  normalize?: boolean
  height?: number | string
  valuePrefix?: string
  className?: string
}

interface Row {
  time: string | number
  name: string
  value: number
}

// Axes/crosshair use CSS variables directly (resolved by the canvas host context).
const VAR_THEME: AxisTheme = { muted: "var(--muted-foreground)", border: "var(--border)" }

export function MultiSeriesChart({
  series,
  variant = "area",
  normalize = false,
  height = 220,
  valuePrefix = "",
  className,
}: MultiSeriesChartProps) {
  // Hoisted guard: bail before any hook touches null/undefined or empty series.
  // Returning the same React node type (a div) keeps hook order stable for the
  // VChart render path below.
  const isEmpty = !series || series.length === 0 || series.every((s) => !s.data || s.data.length === 0)

  // Resolve the palette from theme tokens (O/G/Y inside the dashboard scope).
  const vars = useThemeVars(["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5"])
  const palette = [
    resolveColorToken("var(--chart-1)", vars) || "#f97316",
    resolveColorToken("var(--chart-2)", vars) || "#10b981",
    resolveColorToken("var(--chart-3)", vars) || "#eab308",
    resolveColorToken("var(--chart-4)", vars) || "#f59e0b",
    resolveColorToken("var(--chart-5)", vars) || "#84cc16",
  ]

  // Map each series name to its palette color (order matches the legend).
  const colorByName = useMemo<Record<string, string>>(() => {
    const m: Record<string, string> = {}
    series.forEach((s, i) => {
      m[s.name] = palette[i % palette.length]
    })
    return m
  }, [series, palette])

  // series: flatten to long-format so VChart creates one series per name.
  const values = useMemo<Row[]>(() => {
    const out: Row[] = []
    for (const s of series) {
      const first = s.data[0]?.value
      for (const p of s.data) {
        const v = normalize && first ? ((p.value - first) / first) * 100 : p.value
        out.push({ time: p.time, name: s.name, value: v })
      }
    }
    return out
  }, [series, normalize])

  const spec = useMemo(
    () =>
      asSpec({
        type: variant === "line" ? "line" : "area",
        // series
        data: { id: "multi", values },
        xField: "time",
        yField: "value",
        seriesField: "name",
        // layout
        ...LAYOUT.padded,
        background: "transparent",
        // marks + palette (line has no per-series stroke → uses palette)
        color: palette,
        line: { style: { lineWidth: 2 } },
        ...(variant === "area"
          ? {
              // Per-series vertical gradient fill (series color → transparent).
              area: {
                style: {
                  fill: (datum: { name?: string }) => {
                    const color = colorByName[datum.name ?? ""] ?? palette[0]
                    return {
                      gradient: "linear",
                      x0: 0,
                      y0: 0,
                      x1: 0,
                      y1: 1,
                      stops: [
                        { offset: 0, color, opacity: 0.32 },
                        { offset: 1, color, opacity: 0 },
                      ],
                    }
                  },
                },
              },
            }
          : { point: { style: { visible: false } } }),
        // components
        legend: { visible: true, position: "top", maxRow: 1, item: { shape: { style: { symbolType: "circle" } } } },
        axes: buildAxes(VAR_THEME, { valuePrefix, normalize, zero: true, scale: true }),
        crosshair: buildCrosshair("var(--muted-foreground)", false, true),
        tooltip: { visible: true },
        ...ANIMATION,
      }),
    [values, variant, palette, colorByName, normalize, valuePrefix],
  )

  if (isEmpty || !values.length) {
    return (
      <div className={cn("flex items-center justify-center text-sm text-muted-foreground", className)} style={{ height }}>
        No data
      </div>
    )
  }

  const resolvedHeight = typeof height === "number" ? `${height}px` : height

  return (
    <div className={cn("w-full", className)} style={{ height: resolvedHeight }}>
      <VChart spec={spec} />
    </div>
  )
}
