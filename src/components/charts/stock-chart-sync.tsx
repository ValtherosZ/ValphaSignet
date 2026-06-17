import { useCallback, useMemo, useRef } from "react"
import { VChart, type ISpec, type IVChart } from "@visactor/react-vchart"
import { Skeleton } from "@/components/ui/skeleton"
import { useThemeVars, resolveColorToken } from "@/lib/chart-theme"
import { cn } from "@/lib/utils"

interface StockChartSyncProps {
  /** Daily candles; both price and volume are derived from these. */
  data: { date: string; close: number; volume: number }[]
  loading?: boolean
  valuePrefix?: string
  className?: string
}

interface Point {
  time: string
  value: number
}

interface DimensionHoverEvent {
  dimensionInfo?: Array<{ value?: string | number }>
}

// VChart's setDimensionIndex accepts null at runtime (to clear the highlight),
// even though its public type only allows string | number.
type DimensionSync = {
  setDimensionIndex: (value: string | number | null, option?: { tooltip?: boolean }) => void
}

function toDate(time: string | number): Date {
  const s = String(time)
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return new Date(`${s.slice(0, 10)}T00:00:00Z`)
  return new Date(typeof time === "number" ? time * 1000 : time)
}

function formatAxisDate(time: unknown): string {
  if (typeof time !== "string" && typeof time !== "number") return ""
  const d = toDate(time)
  if (Number.isNaN(d.getTime())) return String(time)
  return d.toLocaleDateString(undefined, { month: "short", day: "2-digit" })
}

function formatFullDate(time: unknown): string {
  if (typeof time !== "string" && typeof time !== "number") return ""
  const d = toDate(time)
  if (Number.isNaN(d.getTime())) return String(time)
  return d.toLocaleDateString(undefined, { month: "short", day: "2-digit", year: "numeric" })
}

function formatPrice(value: unknown, prefix: string): string {
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n)) return `${prefix}--`
  return `${prefix}${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
}

function formatVolume(value: unknown): string {
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n)) return "--"
  const abs = Math.abs(n)
  if (abs >= 1e9) return `${(n / 1e9).toFixed(2)}B`
  if (abs >= 1e6) return `${(n / 1e6).toFixed(2)}M`
  if (abs >= 1e3) return `${(n / 1e3).toFixed(1)}K`
  return String(n)
}

export function StockChartSync({ data, loading = false, valuePrefix = "", className }: StockChartSyncProps) {
  const priceRef = useRef<IVChart | null>(null)
  const volumeRef = useRef<IVChart | null>(null)

  // Resolve theme tokens to concrete colors (canvas can't read var()).
  const vars = useThemeVars(["--chart-1", "--chart-3", "--muted-foreground", "--border"])
  const priceColor = resolveColorToken("var(--chart-1)", vars) || "#f97316"
  const volumeColor = resolveColorToken("var(--chart-3)", vars) || "#6b7280"
  const muted = resolveColorToken("var(--muted-foreground)", vars) || "#94a3b8"
  const border = resolveColorToken("var(--border)", vars) || "#e5e7eb"

  const pricePoints = useMemo<Point[]>(() => data.map((c) => ({ time: c.date, value: c.close })), [data])
  const volumePoints = useMemo<Point[]>(() => data.map((c) => ({ time: c.date, value: c.volume })), [data])

  // Linked crosshair: hovering one chart highlights the same date on the other.
  const onPriceHover = useCallback((params: DimensionHoverEvent) => {
    const v = params?.dimensionInfo?.[0]?.value ?? null
    ;(volumeRef.current as unknown as DimensionSync | null)?.setDimensionIndex(v, { tooltip: false })
  }, [])
  const onVolumeHover = useCallback((params: DimensionHoverEvent) => {
    const v = params?.dimensionInfo?.[0]?.value ?? null
    ;(priceRef.current as unknown as DimensionSync | null)?.setDimensionIndex(v, { tooltip: false })
  }, [])

  const priceSpec = useMemo(
    () => buildPriceSpec(pricePoints, priceColor, muted, border, valuePrefix),
    [pricePoints, priceColor, muted, border, valuePrefix],
  )
  const volumeSpec = useMemo(
    () => buildVolumeSpec(volumePoints, volumeColor, muted, border),
    [volumePoints, volumeColor, muted, border],
  )

  if (loading) {
    return (
      <div className={cn("w-full space-y-2", className)}>
        <Skeleton className="h-[280px] w-full rounded-lg" />
        <Skeleton className="h-[120px] w-full rounded-lg" />
      </div>
    )
  }

  if (!data.length) {
    return <div className="py-12 text-center text-sm text-muted-foreground">No data available</div>
  }

  return (
    <div className={cn("w-full", className)}>
      <div style={{ height: 280 }}>
        <VChart ref={priceRef} spec={priceSpec} onDimensionHover={onPriceHover} />
      </div>
      <div className="mt-2" style={{ height: 120 }}>
        <VChart ref={volumeRef} spec={volumeSpec} onDimensionHover={onVolumeHover} />
      </div>
    </div>
  )
}

function buildPriceSpec(values: Point[], color: string, muted: string, border: string, prefix: string): ISpec {
  const spec = {
    type: "area",
    data: { values },
    xField: "time",
    yField: "value",
    padding: { top: 10, right: 48, bottom: 4, left: 8 },
    background: "transparent",
    area: {
      style: {
        fill: {
          gradient: "linear",
          x0: 0, y0: 0, x1: 0, y1: 1,
          stops: [
            { offset: 0, color, opacity: 0.3 },
            { offset: 1, color, opacity: 0 },
          ],
        },
      },
    },
    line: { style: { stroke: color, lineWidth: 2 } },
    axes: [
      {
        type: "band",
        orient: "bottom",
        domainLine: { visible: false },
        tick: { visible: false },
        grid: { visible: false },
        sampling: false,
        label: { visible: false },
      },
      {
        type: "linear",
        orient: "right",
        domainLine: { visible: false },
        tick: { visible: false },
        grid: { visible: true, style: { stroke: border, lineDash: [4, 4] } },
        label: {
          style: { fill: muted, fontSize: 11 },
          formatMethod: (v: number) => formatPrice(v, prefix),
        },
      },
    ],
    crosshair: {
      xField: { visible: true, line: { style: { stroke: muted, lineWidth: 1, lineDash: [4, 4] } } },
    },
    tooltip: {
      visible: true,
      dimension: {
        title: { value: (d: Point) => formatFullDate(d.time) },
        content: [{ key: "Close", value: (d: Point) => formatPrice(d.value, prefix) }],
      },
    },
  }
  return spec as unknown as ISpec
}

function buildVolumeSpec(values: Point[], color: string, muted: string, border: string): ISpec {
  const spec = {
    type: "bar",
    data: { values },
    xField: "time",
    yField: "value",
    padding: { top: 4, right: 48, bottom: 24, left: 8 },
    background: "transparent",
    bar: { style: { fill: color, fillOpacity: 0.55 } },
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
        label: {
          style: { fill: muted, fontSize: 11 },
          formatMethod: (v: number) => formatVolume(v),
        },
      },
    ],
    crosshair: {
      xField: { visible: true, line: { style: { stroke: muted, lineWidth: 1, lineDash: [4, 4] } } },
    },
    tooltip: {
      visible: true,
      dimension: {
        title: { value: (d: Point) => formatFullDate(d.time) },
        content: [{ key: "Volume", value: (d: Point) => formatVolume(d.value) }],
      },
    },
  }
  return spec as unknown as ISpec
}
