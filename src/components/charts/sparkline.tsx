import { useMemo } from "react"
import { VChart, type ISpec } from "@visactor/react-vchart"
import { useThemeVars, resolveColorToken, extractVarNames } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"

interface SparklineProps {
  data: { time: string | number; value: number }[]
  /** CSS variable or hex. */
  color?: string
  height?: number | string
  className?: string
}

export function Sparkline({ data, color = "var(--chart-1)", height = 48, className }: SparklineProps) {
  const varNames = useMemo(
    () => Array.from(new Set([...extractVarNames(color)])),
    [color],
  )
  const vars = useThemeVars(varNames)
  const main = resolveColorToken(color, vars) || "#10b981"
  const resolvedHeight = typeof height === "number" ? `${height}px` : height

  const spec = useMemo(() => {
    const s = {
      type: "area",
      data: { values: data },
      xField: "time",
      yField: "value",
      padding: 0,
      background: "transparent",
      area: {
        style: {
          fill: {
            gradient: "linear",
            x0: 0,
            y0: 0,
            x1: 0,
            y1: 1,
            stops: [
              { offset: 0, color: main, opacity: 0.3 },
              { offset: 1, color: main, opacity: 0 },
            ],
          },
        },
      },
      line: { style: { stroke: main, lineWidth: 1.5 } },
      axes: [{ visible: false }, { visible: false }],
      tooltip: { visible: false },
      crosshair: { visible: false },
      animation: false,
    }
    return s as unknown as ISpec
  }, [data, main])

  if (!data.length) return null

  return (
    <div className={cn("w-full", className)} style={{ height: resolvedHeight }}>
      <VChart spec={spec} />
    </div>
  )
}
