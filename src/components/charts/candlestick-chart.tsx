import { useMemo } from "react"
import { VChart, type ISpec } from "@visactor/react-vchart"
import { useThemeVars, resolveColorToken } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"

interface CandlestickChartProps {
  data: { time: string; open: number; high: number; low: number; close: number }[]
  height?: number | string
  className?: string
}

export function CandlestickChart({ data, height = 400, className }: CandlestickChartProps) {
  // Hoisted guard.
  const isEmpty = !data || data.length === 0

  const vars = useThemeVars(["--chart-2", "--muted-foreground", "--border"])
  const upColor = resolveColorToken("var(--chart-2)", vars) || "#10b981"
  const downColor = "#94a3b8" // neutral (no red)
  const muted = resolveColorToken("var(--muted-foreground)", vars) || "#94a3b8"
  const border = resolveColorToken("var(--border)", vars) || "#e5e7eb"

  const spec = useMemo(
    () =>
      ({
        type: "candlestick",
        data: { values: data },
        xField: "time",
        riseColor: upColor,
        fallColor: downColor,
        axes: [
          { type: "band", orient: "bottom", domainLine: { visible: false }, tick: { visible: false }, grid: { visible: false }, sampling: false, label: { style: { fill: muted, fontSize: 11 } } },
          { type: "linear", orient: "right", domainLine: { visible: false }, tick: { visible: false }, grid: { visible: true, style: { stroke: border, lineDash: [4, 4] } }, label: { style: { fill: muted, fontSize: 11 } } },
        ],
        tooltip: { visible: true },
        crosshair: { xField: { visible: true, line: { style: { stroke: muted, lineWidth: 1, lineDash: [4, 4] } } } },
        padding: { top: 16, right: 48, bottom: 24, left: 8 },
        background: "transparent",
      }) as unknown as ISpec,
    [data, upColor, downColor, muted, border],
  )

  if (isEmpty || !data.length) {
    return <div className={cn("flex items-center justify-center text-sm text-muted-foreground", className)} style={{ height }}>No data</div>
  }

  const h = typeof height === "number" ? `${height}px` : height
  return <div className={cn("w-full", className)} style={{ height: h }}><VChart spec={spec} /></div>
}
