import { useMemo } from "react"
import { VChart } from "@visactor/react-vchart"
import { useThemeVars, resolveColorToken, extractVarNames } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"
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
} from "./vchart-spec"

export interface TimeSeriesPoint {
  time: string | number
  value: number
}

export interface TimeSeriesChartProps {
  /** Points: { time, value }. `time` = date string (e.g. "2026-06-17"). */
  data: TimeSeriesPoint[]
  /** Stroke / gradient color. Accepts a CSS variable, e.g. "var(--primary)". */
  color?: string
  /** Container height. Number => px; string passed through (e.g. "100%"). */
  height?: number | string
  /** Prefix shown before values, e.g. "$". */
  valuePrefix?: string
  /** Override y-axis + tooltip value formatting (e.g. compact market cap). */
  formatY?: (v: number) => string
  className?: string
}

function buildSpec(
  data: TimeSeriesPoint[],
  mainColor: string,
  muted: string,
  border: string,
  valuePrefix: string,
  formatY?: (v: number) => string,
): ReturnType<typeof asSpec> {
  return asSpec({
    type: "area",
    // series: data + field mapping
    data: { id: "timeSeriesData", values: data },
    xField: "time",
    yField: "value",
    // layout
    ...LAYOUT.padded,
    // marks: gradient area fill + solid line on top
    area: gradientAreaMark(mainColor),
    line: lineMark(mainColor),
    // components
    axes: buildAxes({ muted, border }, { valuePrefix, formatY }),
    crosshair: buildCrosshair(muted, true),
    tooltip: buildTooltip(
      (d: Datum) => formatFullDate(d.time),
      (d: Datum) => (formatY ? formatY(d.value as number) : formatValue(d.value, valuePrefix)),
    ),
  })
}

export function TimeSeriesChart({
  data,
  color = "var(--primary)",
  height = 260,
  valuePrefix = "",
  formatY,
  className,
}: TimeSeriesChartProps) {
  // Hoisted guard: VChart crashes on null/empty values (GH #1). Previously this
  // component had NO guard at all and always rendered <VChart spec>, which is
  // unsafe if a caller passes undefined (e.g. query still loading).
  const isEmpty = !data || data.length === 0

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
    () => buildSpec(data ?? [], mainColor, muted, border, valuePrefix, formatY),
    [data, mainColor, muted, border, valuePrefix, formatY],
  )

  if (isEmpty) {
    return (
      <div className={cn("flex items-center justify-center text-sm text-muted-foreground", className)} style={{ height: typeof height === "number" ? `${height}px` : height }}>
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
