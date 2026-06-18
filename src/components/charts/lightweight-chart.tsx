import { useEffect, useRef } from "react"
import { createChart, AreaSeries, LineSeries, type IChartApi, type ISeriesApi } from "lightweight-charts"
import { useIsClient } from "@/hooks/use-is-client"
import { cn } from "@/lib/utils"

/**
 * Reusable TradingView Lightweight Charts wrapper (v5).
 *
 * Kept as an AVAILABLE alternative to VChart ("both" libraries). Not wired into
 * the dashboard by default — VChart remains the primary chart engine there.
 *
 * - SSR-safe: only creates the chart after mount (uses window/canvas).
 * - Responsive: `autoSize: true` lets LW resize to its container (ResizeObserver
 *   built in) — works inside a bento card / sidebar toggle.
 * - Clean up: chart.remove() + observers disposed on unmount (no leaks).
 */
interface LightweightChartProps {
  /** { time, value }. `time` = 'YYYY-MM-DD' string or UNIX seconds. */
  data: { time: string | number; value: number }[]
  type?: "area" | "line"
  /** Hex color for the line/area (alpha stops are derived from it). */
  color?: string
  height?: number | string
  className?: string
}

export function LightweightChart({
  data,
  type = "area",
  color = "#f97316",
  height = 260,
  className,
}: LightweightChartProps) {
  const isClient = useIsClient()
  const containerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<ISeriesApi<"Area" | "Line"> | null>(null)

  // Create the chart once (and whenever the series type changes).
  useEffect(() => {
    if (!isClient || !containerRef.current) return
    const el = containerRef.current

    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { color: "transparent" },
        textColor: "#6b7280",
        fontFamily: "inherit",
      },
      grid: {
        vertLines: { color: "rgba(0,0,0,0.04)" },
        horzLines: { color: "rgba(0,0,0,0.06)" },
      },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false },
      crosshair: { mode: 1 },
    })

    const series = chart.addSeries(
      type === "line" ? LineSeries : AreaSeries,
      {
        color,
        lineColor: color,
        lineWidth: 2,
        ...(type === "area"
          ? { lineColor: color, topColor: `${color}59`, bottomColor: `${color}00` }
          : {}),
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ) as ISeriesApi<"Area" | "Line">

    chartRef.current = chart
    seriesRef.current = series

    return () => {
      chart.remove()
      chartRef.current = null
      seriesRef.current = null
    }
  }, [isClient, type])

  // Push data whenever it changes (also covers live/streaming updates).
  useEffect(() => {
    const s = seriesRef.current
    if (!s) return
    s.setData(
      data.map((d) => ({ time: d.time, value: d.value })) as unknown as Parameters<typeof s.setData>[0],
    )
  }, [data])

  // Recolor when the color prop changes.
  useEffect(() => {
    seriesRef.current?.applyOptions(
      type === "line"
        ? { color, lineColor: color }
        : { lineColor: color, topColor: `${color}59`, bottomColor: `${color}00` },
    )
  }, [color, type])

  const resolvedHeight = typeof height === "number" ? `${height}px` : height

  if (!isClient) {
    // SSR placeholder (no window access).
    return <div className={cn("w-full", className)} style={{ height: resolvedHeight }} />
  }

  return <div ref={containerRef} className={cn("w-full", className)} style={{ height: resolvedHeight }} />
}
