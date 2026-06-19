import { useMemo } from "react"
import { VChart, type ISpec } from "@visactor/react-vchart"
import { useThemeVars, resolveColorToken } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"

export interface ScatterPoint {
  x: number
  y: number
  size?: number
  name?: string
  group?: string
}

interface ScatterChartProps {
  data: ScatterPoint[]
  height?: number | string
  className?: string
}

export function ScatterChart({ data, height = 260, className }: ScatterChartProps) {
  // Hoisted guard: prevents `data.some` below from throwing on null/undefined.
  const isEmpty = !data || data.length === 0

  const vars = useThemeVars(["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--muted-foreground", "--border"])
  const palette = [
    resolveColorToken("var(--chart-1)", vars) || "#f97316",
    resolveColorToken("var(--chart-2)", vars) || "#10b981",
    resolveColorToken("var(--chart-3)", vars) || "#eab308",
    resolveColorToken("var(--chart-4)", vars) || "#f59e0b",
    resolveColorToken("var(--chart-5)", vars) || "#84cc16",
  ]
  const muted = resolveColorToken("var(--muted-foreground)", vars) || "#94a3b8"
  const border = resolveColorToken("var(--border)", vars) || "#e5e7eb"
  const hasGroups = (data ?? []).some((d) => d.group)

  const spec = useMemo(
    () =>
      ({
        type: "scatter",
        data: { values: data },
        xField: "x",
        yField: "y",
        sizeField: "size",
        seriesField: hasGroups ? "group" : undefined,
        size: { type: "linear", range: [6, 36] },
        color: palette,
        point: { style: { fillOpacity: 0.55, stroke: "#ffffff", lineWidth: 1 } },
        axes: [
          { type: "linear", orient: "bottom", domainLine: { visible: false }, tick: { visible: false }, grid: { visible: true, style: { stroke: border, lineDash: [4, 4] } }, label: { style: { fill: muted, fontSize: 11 } } },
          { type: "linear", orient: "left", domainLine: { visible: false }, tick: { visible: false }, grid: { visible: true, style: { stroke: border, lineDash: [4, 4] } }, label: { style: { fill: muted, fontSize: 11 } } },
        ],
        legend: { visible: hasGroups, position: "top" },
        tooltip: { visible: true },
        padding: { top: 16, right: 16, bottom: 24, left: 48 },
        background: "transparent",
      }) as unknown as ISpec,
    [data, palette, muted, border, hasGroups],
  )

  if (isEmpty || !data.length) {
    return <div className={cn("flex items-center justify-center text-sm text-muted-foreground", className)} style={{ height }}>No data</div>
  }

  const h = typeof height === "number" ? `${height}px` : height
  return <div className={cn("w-full", className)} style={{ height: h }}><VChart spec={spec} /></div>
}
