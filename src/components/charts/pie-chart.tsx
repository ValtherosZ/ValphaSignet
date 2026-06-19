import { useMemo } from "react"
import { VChart, type ISpec } from "@visactor/react-vchart"
import { useThemeVars, resolveColorToken } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"

interface PieChartData {
  name: string
  value: number
}

interface PieChartProps {
  data: PieChartData[]
  donut?: boolean
  height?: number | string
  className?: string
}

export function PieChart({ data, donut = true, height = 240, className }: PieChartProps) {
  // Hoisted guard.
  const isEmpty = !data || data.length === 0

  const vars = useThemeVars(["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5", "--muted-foreground"])
  const palette = [
    resolveColorToken("var(--chart-1)", vars) || "#f97316",
    resolveColorToken("var(--chart-2)", vars) || "#10b981",
    resolveColorToken("var(--chart-3)", vars) || "#eab308",
    resolveColorToken("var(--chart-4)", vars) || "#f59e0b",
    resolveColorToken("var(--chart-5)", vars) || "#84cc16",
  ]
  const muted = resolveColorToken("var(--muted-foreground)", vars) || "#94a3b8"

  const spec = useMemo(
    () =>
      ({
        type: "pie",
        data: { values: data },
        valueField: "value",
        categoryField: "name",
        outerRadius: 0.8,
        innerRadius: donut ? 0.55 : 0,
        color: palette,
        label: {
          visible: true,
          position: "outside",
          text: "{_percent_}%",
          style: { fill: muted, fontSize: 11 },
        },
        legend: { visible: true, position: "right", maxRow: 6 },
        tooltip: { visible: true },
        title: { visible: false },
        background: "transparent",
        padding: 0,
      }) as unknown as ISpec,
    [data, donut, palette, muted],
  )

  if (isEmpty || !data.length) {
    return <div className={cn("flex items-center justify-center text-sm text-muted-foreground", className)} style={{ height }}>No data</div>
  }

  const h = typeof height === "number" ? `${height}px` : height
  return <div className={cn("w-full", className)} style={{ height: h }}><VChart spec={spec} /></div>
}
