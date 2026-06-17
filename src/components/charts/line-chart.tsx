import { useMemo } from "react"
import { VChart, type ISpec } from "@visactor/react-vchart"
import { useThemeVars, resolveColorToken, extractVarNames } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"

interface LineChartProps {
  data: { time: string | number; value: number }[]
  /** CSS variable or hex for the line stroke. */
  color?: string
  height?: number | string
  valuePrefix?: string
  className?: string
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

function formatFullDate(time: unknown): string {
  if (typeof time !== "string" && typeof time !== "number") return ""
  const d = toDate(time as string | number)
  if (Number.isNaN(d.getTime())) return String(time)
  return d.toLocaleDateString(undefined, { month: "short", day: "2-digit", year: "numeric" })
}

function formatValue(value: unknown, prefix: string): string {
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n)) return `${prefix}--`
  return `${prefix}${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
}

export function LineChart({
  data,
  color = "var(--chart-2)",
  height = 200,
  valuePrefix = "",
  className,
}: LineChartProps) {
  const varNames = useMemo(
    () => Array.from(new Set(["--muted-foreground", "--border", ...extractVarNames(color)])),
    [color],
  )
  const vars = useThemeVars(varNames)

  const main = resolveColorToken(color, vars)
  const muted = resolveColorToken("var(--muted-foreground)", vars) || "#94a3b8"
  const border = resolveColorToken("var(--border)", vars) || "#e5e7eb"

  const spec = useMemo(() => {
    const s = {
      type: "line",
      data: { values: data },
      xField: "time",
      yField: "value",
      padding: { top: 10, right: 48, bottom: 24, left: 8 },
      background: "transparent",
      line: { style: { stroke: main, lineWidth: 2 } },
      point: { style: { visible: false } },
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
            formatMethod: (v: unknown) => formatAxisDate(v),
          },
        },
        {
          type: "linear",
          orient: "right",
          domainLine: { visible: false },
          tick: { visible: false },
          grid: { visible: true, style: { stroke: border, lineDash: [4, 4] } },
          zero: true,
          label: {
            style: { fill: muted, fontSize: 11 },
            formatMethod: (v: number) => formatValue(v, valuePrefix),
          },
        },
      ],
      crosshair: {
        xField: { visible: true, line: { style: { stroke: muted, lineWidth: 1, lineDash: [4, 4] } } },
      },
      tooltip: {
        visible: true,
        dimension: {
          title: { value: (d: { time: string | number }) => formatFullDate(d.time) },
          content: [
            { key: "Value", value: (d: { value: number }) => formatValue(d.value, valuePrefix) },
          ],
        },
      },
    }
    return s as unknown as ISpec
  }, [data, main, muted, border, valuePrefix])

  if (!data.length) {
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
