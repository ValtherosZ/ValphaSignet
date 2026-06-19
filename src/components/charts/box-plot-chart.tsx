import { useMemo } from "react"
import { VChart, type ISpec } from "@visactor/react-vchart"
import { useThemeVars, resolveColorToken } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"

interface BoxPlotDatum {
  x: string
  min: number
  q1: number
  median: number
  q3: number
  max: number
}

interface BoxPlotChartProps {
  data: BoxPlotDatum[]
  height?: number | string
  className?: string
}

export function BoxPlotChart({ data, height = 240, className }: BoxPlotChartProps) {
  // Hoisted guard.
  const isEmpty = !data || data.length === 0

  const vars = useThemeVars(["--chart-1", "--muted-foreground", "--border"])
  const boxColor = resolveColorToken("var(--chart-1)", vars) || "#f97316"
  const muted = resolveColorToken("var(--muted-foreground)", vars) || "#94a3b8"
  const border = resolveColorToken("var(--border)", vars) || "#e5e7eb"

  const spec = useMemo(
    () =>
      ({
        type: "boxPlot",
        data: { values: data },
        xField: "x",
        yField: ["min", "q1", "median", "q3", "max"],
        boxPlot: {
          style: {
            fill: boxColor,
            fillOpacity: 0.25,
            stroke: boxColor,
            lineWidth: 1.5,
          },
        },
        axes: [
          { type: "band", orient: "bottom", domainLine: { visible: false }, tick: { visible: false }, grid: { visible: false }, label: { style: { fill: muted, fontSize: 11 } } },
          { type: "linear", orient: "right", domainLine: { visible: false }, tick: { visible: false }, grid: { visible: true, style: { stroke: border, lineDash: [4, 4] } }, label: { style: { fill: muted, fontSize: 11 } } },
        ],
        tooltip: { visible: true },
        crosshair: { xField: { visible: true, line: { style: { stroke: muted, lineWidth: 1, lineDash: [4, 4] } } } },
        padding: { top: 16, right: 48, bottom: 24, left: 8 },
        background: "transparent",
      }) as unknown as ISpec,
    [data, boxColor, muted, border],
  )

  if (isEmpty || !data.length) {
    return <div className={cn("flex items-center justify-center text-sm text-muted-foreground", className)} style={{ height }}>No data</div>
  }

  const h = typeof height === "number" ? `${height}px` : height
  return <div className={cn("w-full", className)} style={{ height: h }}><VChart spec={spec} /></div>
}
