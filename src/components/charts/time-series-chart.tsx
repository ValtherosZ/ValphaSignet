import { useMemo } from "react"
import { VChart, type ISpec } from "@visactor/react-vchart"
import { useThemeVars, resolveColorToken, extractVarNames } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"

export interface TimeSeriesPoint {
  time: string | number
  value: number
}

export interface TimeSeriesChartProps {
  /** TradingView-style points: { time, value }. `time` = date string (e.g. "2026-06-17"). */
  data: TimeSeriesPoint[]
  /** Stroke / gradient color. Accepts a CSS variable, e.g. "var(--primary)". */
  color?: string
  /** Container height. Number => px; string passed through (e.g. "100%"). */
  height?: number | string
  /** Prefix shown before values, e.g. "$". */
  valuePrefix?: string
  className?: string
}

function toDate(time: string | number): Date {
  const s = String(time)
  // Force UTC for plain YYYY-MM-DD so the displayed day never shifts by timezone.
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return new Date(`${s.slice(0, 10)}T00:00:00Z`)
  const ms = typeof time === "number" ? (time > 1e12 ? time : time * 1000) : Date.parse(s)
  return new Date(ms)
}

function formatAxisDate(time: unknown): string {
  if (typeof time !== "string" && typeof time !== "number") return ""
  const d = toDate(time)
  if (Number.isNaN(d.getTime())) return String(time)
  return d.toLocaleDateString(undefined, { month: "short", day: "2-digit" })
}

function formatFullDate(time: unknown): string {
  if (typeof time !== "string" && typeof time !== "number") return ""
  const d = toDate(time)
  if (Number.isNaN(d.getTime())) return String(time)
  return d.toLocaleDateString(undefined, { month: "short", day: "2-digit", year: "numeric" })
}

function formatValue(value: unknown, prefix: string): string {
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n)) return `${prefix}--`
  return `${prefix}${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
}

function buildSpec(
  data: TimeSeriesPoint[],
  mainColor: string,
  muted: string,
  border: string,
  valuePrefix: string,
): ISpec {
  const spec = {
    type: "area",
    data: { id: "timeSeriesData", values: data },
    xField: "time",
    yField: "value",
    padding: { top: 16, right: 48, bottom: 24, left: 8 },

    // Gradient fill fading top -> bottom, with a solid line on top.
    area: {
      style: {
        fill: {
          gradient: "linear",
          x0: 0,
          y0: 0,
          x1: 0,
          y1: 1,
          stops: [
            { offset: 0, color: mainColor, opacity: 0.35 },
            { offset: 1, color: mainColor, opacity: 0 },
          ],
        },
      },
    },
    line: { style: { stroke: mainColor, lineWidth: 2 } },

    axes: [
      {
        type: "band",
        orient: "bottom",
        domainLine: { visible: false },
        tick: { visible: false },
        grid: { visible: false },
        sampling: false,
        label: {
          style: { fill: muted, fontSize: 11 },
          formatMethod: (val: unknown) => formatAxisDate(val),
        },
      },
      {
        type: "linear",
        orient: "right",
        domainLine: { visible: false },
        tick: { visible: false },
        grid: { visible: true, style: { stroke: border, lineDash: [4, 4] } },
        label: {
          style: { fill: muted, fontSize: 11 },
          formatMethod: (val: number) => formatValue(val, valuePrefix),
        },
      },
    ],

    crosshair: {
      xField: {
        visible: true,
        line: { style: { stroke: muted, lineWidth: 1, lineDash: [4, 4] } },
      },
      yField: {
        visible: true,
        line: { style: { stroke: muted, lineWidth: 1, lineDash: [4, 4] } },
      },
    },

    tooltip: {
      visible: true,
      dimension: {
        title: { value: (datum: TimeSeriesPoint) => formatFullDate(datum.time) },
        content: [
          { key: "Value", value: (datum: TimeSeriesPoint) => formatValue(datum.value, valuePrefix) },
        ],
      },
    },
  }
  return spec as unknown as ISpec
}

export function TimeSeriesChart({
  data,
  color = "var(--primary)",
  height = 260,
  valuePrefix = "",
  className,
}: TimeSeriesChartProps) {
  // Canvas can't read CSS vars, so resolve every referenced var reactively.
  const varNames = useMemo(
    () => Array.from(new Set(["--muted-foreground", "--border", ...extractVarNames(color)])),
    [color],
  )
  const vars = useThemeVars(varNames)

  const mainColor = resolveColorToken(color, vars)
  const muted = resolveColorToken("var(--muted-foreground)", vars) || "#94a3b8"
  const border = resolveColorToken("var(--border)", vars) || "#e5e7eb"

  const spec = useMemo(
    () => buildSpec(data, mainColor, muted, border, valuePrefix),
    [data, mainColor, muted, border, valuePrefix],
  )

  const resolvedHeight = typeof height === "number" ? `${height}px` : height

  return (
    <div className={cn("w-full", className)} style={{ height: resolvedHeight }}>
      <VChart spec={spec} />
    </div>
  )
}
