import { useEffect, useImperativeHandle, useRef, forwardRef } from "react"
import {
  createChart,
  AreaSeries,
  LineSeries,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts"
import { useIsClient } from "@/hooks/use-is-client"
import { cn } from "@/lib/utils"

/**
 * Reusable TradingView Lightweight Charts wrapper (v5).
 *
 * - SSR-safe: chart created only after mount.
 * - Responsive via autoSize (ResizeObserver built in).
 * - Imperative streaming: `ref.update(time, value)` calls series.update() so a
 *   parent can paint live ticks without re-rendering React.
 * - Clean up: chart.remove() on unmount (no leaks).
 */
export interface LightweightChartHandle {
  /** Append/replace a single point via series.update() (true streaming). */
  update: (time: number, value: number) => void
  /** Replace the whole series. */
  setData: (data: { time: number; value: number }[]) => void
}

interface LightweightChartProps {
  /** Seed data. `time` may be 'YYYY-MM-DD' or UNIX seconds. */
  data?: { time: string | number; value: number }[]
  type?: "area" | "line"
  color?: string
  height?: number | string
  className?: string
}

function toUnix(t: string | number): UTCTimestamp {
  if (typeof t === "number") return t as UTCTimestamp
  return Math.floor(new Date(t + "T00:00:00Z").getTime() / 1000) as UTCTimestamp
}

export const LightweightChart = forwardRef<LightweightChartHandle, LightweightChartProps>(
  function LightweightChart({ data, type = "area", color = "#f97316", height = 260, className }, ref) {
    const isClient = useIsClient()
    const containerRef = useRef<HTMLDivElement>(null)
    const chartRef = useRef<IChartApi | null>(null)
    const seriesRef = useRef<ISeriesApi<"Area" | "Line"> | null>(null)

    // Create the chart once (recreate when the series type changes).
    useEffect(() => {
      if (!isClient || !containerRef.current) return
      const el = containerRef.current

      const chart = createChart(el, {
        autoSize: true,
        layout: { background: { color: "transparent" }, textColor: "#6b7280", fontFamily: "inherit" },
        grid: {
          vertLines: { color: "rgba(148,163,184,0.10)" },
          horzLines: { color: "rgba(148,163,184,0.10)" },
        },
        rightPriceScale: { borderVisible: false },
        timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
        crosshair: { mode: 1 },
      })

      const series = chart.addSeries(
        type === "line" ? LineSeries : AreaSeries,
        {
          color,
          lineColor: color,
          lineWidth: 2,
          ...(type === "area"
            ? { topColor: `${color}59`, bottomColor: `${color}00` }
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

    // Seed data.
    useEffect(() => {
      const s = seriesRef.current
      if (!s || !data) return
      s.setData(
        data.map((d) => ({ time: toUnix(d.time), value: d.value })) as unknown as Parameters<typeof s.setData>[0],
      )
    }, [data])

    // Recolor when color/type changes.
    useEffect(() => {
      seriesRef.current?.applyOptions(
        type === "line"
          ? { color, lineColor: color }
          : { lineColor: color, topColor: `${color}59`, bottomColor: `${color}00` },
      )
    }, [color, type])

    // Imperative streaming API.
    useImperativeHandle(ref, () => ({
      update: (time: number, value: number) => {
        seriesRef.current?.update({ time: time as UTCTimestamp, value })
      },
      setData: (d) => {
        seriesRef.current?.setData(
          d.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })) as unknown as Parameters<
            NonNullable<typeof seriesRef.current>["setData"]
          >[0],
        )
      },
    }), [])

    const resolvedHeight = typeof height === "number" ? `${height}px` : height

    if (!isClient) {
      return <div className={cn("w-full", className)} style={{ height: resolvedHeight }} />
    }
    return <div ref={containerRef} className={cn("w-full", className)} style={{ height: resolvedHeight }} />
  },
)
