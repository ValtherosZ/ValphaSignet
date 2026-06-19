import { useMemo } from "react"
import { VChart, type ISpec } from "@visactor/react-vchart"
import { useThemeVars, resolveColorToken } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"

interface BarChartProps {
  data: { label: string; value: number }[]
  /** Color positive/negative bars differently (green/red). */
  signed?: boolean
  /** Single color (CSS var or hex) when not signed. Defaults to var(--chart-1). */
  color?: string
  height?: number | string
  valueSuffix?: string
  className?: string
}

export function BarChart({
  data,
  signed = false,
  color,
  height = 280,
  valueSuffix = "",
  className,
}: BarChartProps) {
  // Hoisted guard: prevents `data.map` / `data.length` from throwing on null/undefined.
  const isEmpty = !data || data.length === 0

  const vars = useThemeVars(["--chart-1", "--chart-2", "--muted-foreground", "--border"])
  const up = resolveColorToken("var(--chart-2)", vars) || "#10b981"
  const down = "#94a3b8" // neutral (was red) — calmer, "whiter" look
  const base = color ? resolveColorToken(color, vars) || color : resolveColorToken("var(--chart-1)", vars) || "#f97316"
  const muted = resolveColorToken("var(--muted-foreground)", vars) || "#94a3b8"
  const border = resolveColorToken("var(--border)", vars) || "#e5e7eb"

  const values = useMemo(() => (data ?? []).map((d) => ({ label: d.label, value: d.value })), [data])

  const spec = useMemo(() => {
    const s = {
      type: "bar",
      data: { values },
      // xField = continuous value, yField = category → horizontal bars.
      xField: "value",
      yField: "label",
      padding: { top: 8, right: 16, bottom: 24, left: 8 },
      background: "transparent",
      bar: {
        style: {
          fill: signed
            ? (d: { value?: number }) => (d.value != null && d.value >= 0 ? up : down)
            : base,
          cornerRadius: 4,
        },
      },
      axes: [
        {
          type: "band",
          orient: "left",
          domainLine: { visible: false },
          tick: { visible: false },
          grid: { visible: false },
          label: { style: { fill: muted, fontSize: 11 } },
        },
        {
          type: "linear",
          orient: "bottom",
          domainLine: { visible: false },
          tick: { visible: false },
          grid: { visible: true, style: { stroke: border, lineDash: [4, 4] } },
          zero: true,
          label: {
            style: { fill: muted, fontSize: 11 },
            formatMethod: (v: number) => `${Math.round(v)}${valueSuffix}`,
          },
        },
      ],
      tooltip: { visible: true },
    }
    return s as unknown as ISpec
  }, [values, signed, up, down, base, muted, border, valueSuffix])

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
