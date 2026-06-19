import { useMemo } from "react"
import { VChart } from "@visactor/react-vchart"
import { useThemeVars, resolveColorToken, extractVarNames } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"
import {
  LAYOUT,
  buildAxes,
  buildCrosshair,
  buildTooltip,
  lineMark,
  formatFullDate,
  formatValue,
  asSpec,
  type Datum,
} from "./vchart-spec"

interface LineChartProps {
  data: { time: string | number; value: number }[]
  /** CSS variable or hex for the line stroke. */
  color?: string
  height?: number | string
  valuePrefix?: string
  /** Override y-axis + tooltip value formatting (e.g. percent). */
  formatY?: (v: number) => string
  className?: string
}

export function LineChart({
  data,
  color = "var(--chart-2)",
  height = 200,
  valuePrefix = "",
  formatY,
  className,
}: LineChartProps) {
  // Hoisted guard: prevents downstream `data.length` access on null/undefined.
  const isEmpty = !data || data.length === 0

  const varNames = useMemo(
    () => Array.from(new Set(["--muted-foreground", "--border", ...extractVarNames(color)])),
    [color],
  )
  const vars = useThemeVars(varNames)

  const main = resolveColorToken(color, vars)
  const muted = resolveColorToken("var(--muted-foreground)", vars) || "#94a3b8"
  const border = resolveColorToken("var(--border)", vars) || "#e5e7eb"

  const spec = useMemo(
    () =>
      asSpec({
        type: "line",
        // series
        data: { values: data },
        xField: "time",
        yField: "value",
        // layout
        ...LAYOUT.compact,
        background: "transparent",
        // marks
        line: lineMark(main),
        point: { style: { visible: false } },
        // components
        axes: buildAxes({ muted, border }, { valuePrefix, zero: true, formatY }),
        crosshair: buildCrosshair(muted, false),
        tooltip: buildTooltip(
          (d: Datum) => formatFullDate(d.time),
          (d: Datum) => (formatY ? formatY(d.value as number) : formatValue(d.value, valuePrefix)),
        ),
      }),
    [data, main, muted, border, valuePrefix, formatY],
  )

  if (isEmpty || !data.length) {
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
