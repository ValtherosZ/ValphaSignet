import { useMemo } from "react"
import { VChart, type ISpec } from "@visactor/react-vchart"
import { useThemeVars, resolveColorToken } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"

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

function toDate(time: string | number): Date {
  const s = String(time)
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return new Date(`${s.slice(0, 10)}T00:00:00Z`)
  return new Date(typeof time === "number" ? (time > 1e12 ? time : time * 1000) : time)
}

function formatAxisDate(time: unknown): string {
  if (typeof time !== "string" && typeof time !== "number") return ""
  const d = toDate(time as string | number)
  if (Number.isNaN(d.getTime())) return String(time)
  return d.toLocaleDateString(undefined, { month: "short", day: "2-digit" })
}

function formatY(value: number, normalize: boolean, prefix: string): string {
  if (!Number.isFinite(value)) return "—"
  return normalize ? `${value.toFixed(1)}%` : `${prefix}${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
}

export function MultiSeriesChart({
  series,
  variant = "area",
  normalize = false,
  height = 220,
  valuePrefix = "",
  className,
}: MultiSeriesChartProps) {
  // Resolve the palette from theme tokens (O/G/Y inside the dashboard scope).
  const vars = useThemeVars(["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5"])
  const palette = [
    resolveColorToken("var(--chart-1)", vars) || "#f97316",
    resolveColorToken("var(--chart-2)", vars) || "#10b981",
    resolveColorToken("var(--chart-3)", vars) || "#eab308",
    resolveColorToken("var(--chart-4)", vars) || "#f59e0b",
    resolveColorToken("var(--chart-5)", vars) || "#84cc16",
  ]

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

  const spec = useMemo(() => {
    const base = {
      type: variant === "line" ? "line" : "area",
      data: { id: "multi", values },
      xField: "time",
      yField: "value",
      seriesField: "name",
      padding: { top: 16, right: 48, bottom: 24, left: 8 },
      background: "transparent",
      color: palette,
      line: { style: { lineWidth: 2 } },
      legend: { visible: true },
      axes: [
        {
          type: "band",
          orient: "bottom",
          domainLine: { visible: false },
          tick: { visible: false },
          grid: { visible: false },
          sampling: false,
          label: {
            style: { fill: "var(--muted-foreground)", fontSize: 11 },
            formatMethod: (v: unknown) => formatAxisDate(v),
          },
        },
        {
          type: "linear",
          orient: "right",
          domainLine: { visible: false },
          tick: { visible: false },
          grid: { visible: true, style: { stroke: "var(--border)", lineDash: [4, 4] } },
          zero: true,
          label: {
            style: { fill: "var(--muted-foreground)", fontSize: 11 },
            formatMethod: (v: number) => formatY(v, normalize, valuePrefix),
          },
        },
      ],
      crosshair: {
        xField: { visible: true, line: { style: { stroke: "var(--muted-foreground)", lineWidth: 1, lineDash: [4, 4] } } },
      },
      tooltip: { visible: true },
    }

    if (variant === "area") {
      return { ...base, area: { style: { fillOpacity: 0.18 } } } as unknown as ISpec
    }
    return { ...base, point: { style: { visible: false } } } as unknown as ISpec
  }, [values, variant, palette, normalize, valuePrefix])

  if (!values.length) {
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
