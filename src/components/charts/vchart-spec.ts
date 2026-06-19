import type { ISpec } from "@visactor/react-vchart"

/**
 * Shared VChart building blocks, organized by VChart concepts:
 *   series    → data + field mapping (declared on the chart spec)
 *   mark      → area / line graphic style (gradientAreaMark, flatAreaMark, lineMark)
 *   component → axes, crosshair, tooltip, legend (buildAxes, buildCrosshair, buildTooltip)
 *   layout    → padding (LAYOUT)
 * The typed chart (type: "area" | "line") auto-provides the region + mark graphics;
 * these helpers keep the component/layout config DRY across charts.
 */

export type Datum = Record<string, unknown>

export interface AxisTheme {
  muted: string
  border: string
}

/* ----------------------------- shared formatters ---------------------------- */

export function toDate(time: string | number): Date {
  const s = String(time)
  // Force UTC for plain YYYY-MM-DD so the displayed day never shifts by timezone.
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return new Date(`${s.slice(0, 10)}T00:00:00Z`)
  const ms = typeof time === "number" ? (time > 1e12 ? time : time * 1000) : Date.parse(s)
  return new Date(ms)
}

export function formatAxisDate(time: unknown): string {
  if (typeof time !== "string" && typeof time !== "number") return ""
  const d = toDate(time)
  if (Number.isNaN(d.getTime())) return String(time)
  return d.toLocaleDateString(undefined, { month: "short", day: "2-digit" })
}

export function formatFullDate(time: unknown): string {
  if (typeof time !== "string" && typeof time !== "number") return ""
  const d = toDate(time)
  if (Number.isNaN(d.getTime())) return String(time)
  return d.toLocaleDateString(undefined, { month: "short", day: "2-digit", year: "numeric" })
}

export function formatValue(value: unknown, prefix: string): string {
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n)) return `${prefix}--`
  return `${prefix}${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
}

export function formatPercent(value: number): string {
  return Number.isFinite(value) ? `${value.toFixed(1)}%` : "—"
}

/* --------------------------------- layout ---------------------------------- */

export const LAYOUT = {
  padded: { top: 16, right: 48, bottom: 24, left: 8 },
  compact: { top: 10, right: 48, bottom: 24, left: 8 },
} as const

/* ------------------------------- components -------------------------------- */

/** band (date) x-axis + linear (value) y-axis. `normalize` switches the y label to %.
 *  `formatY` overrides the y-axis value formatting (e.g. compact market cap). */
export function buildAxes(
  theme: AxisTheme,
  opts: { valuePrefix?: string; normalize?: boolean; zero?: boolean; formatY?: (v: number) => string; scale?: boolean } = {},
): unknown {
  const { valuePrefix = "", normalize = false, zero = false, formatY, scale = false } = opts
  return [
    {
      type: "band",
      orient: "bottom",
      domainLine: { visible: false },
      tick: { visible: false },
      grid: { visible: false },
      sampling: false,
      label: {
        style: { fill: theme.muted, fontSize: 11 },
        formatMethod: (v: unknown) => formatAxisDate(v),
      },
    },
    {
      type: "linear",
      orient: "right",
      domainLine: { visible: false },
      tick: { visible: false },
      grid: { visible: true, style: { stroke: theme.border, lineDash: [4, 4] } },
      zero,
      ...(scale ? { tickCount: 5, nice: true } : {}),
      label: {
        style: { fill: theme.muted, fontSize: scale ? 12 : 11, fontWeight: scale ? 500 : 400 },
        formatMethod: (v: number) =>
          formatY ? formatY(v) : normalize ? formatPercent(v) : formatValue(v, valuePrefix),
      },
    },
  ]
}

/** Dashed crosshair; `yField` adds the horizontal line too. `label` shows the x value. */
export function buildCrosshair(stroke: string, yField = false, label = false): unknown {
  const line: Record<string, unknown> = {
    visible: true,
    line: { style: { stroke, lineWidth: 1, lineDash: [4, 4] } },
  }
  if (label) {
    line.label = {
      visible: true,
      style: { fill: stroke, fontSize: 11 },
      formatMethod: (v: unknown) => formatAxisDate(v),
    }
  }
  return yField ? { xField: line, yField: line } : { xField: line }
}

/** Single-series dimension tooltip showing a date title + one value row. */
export function buildTooltip(
  getLabel: (d: Datum) => string,
  getValue: (d: Datum) => string,
  key = "Value",
): unknown {
  return {
    visible: true,
    dimension: {
      title: { value: (d: Datum) => getLabel(d) },
      content: [{ key, value: (d: Datum) => getValue(d) }],
    },
  }
}

/* ---------------------------------- marks ---------------------------------- */

/** Single-color vertical gradient area fill (fading to transparent at the bottom). */
export function gradientAreaMark(color: string, from = 0.35): unknown {
  return {
    style: {
      fill: {
        gradient: "linear",
        x0: 0,
        y0: 0,
        x1: 0,
        y1: 1,
        stops: [
          { offset: 0, color, opacity: from },
          { offset: 1, color, opacity: 0 },
        ],
      },
    },
  }
}

/** Flat area fill (color comes from the series palette). */
export function flatAreaMark(opacity = 0.18): unknown {
  return { style: { fillOpacity: opacity } }
}

/** Solid line stroke. */
export function lineMark(color: string, width = 2): unknown {
  return { style: { stroke: color, lineWidth: width } }
}

/** Cast a spec object to VChart's ISpec (the spec uses stable runtime shapes). */
export function asSpec(spec: unknown): ISpec {
  return spec as unknown as ISpec
}

/** Smooth, calm entrance animation (DESIGN.md: no bounce/elastic).
 *  NOTE: `animationUpdate` is intentionally OMITTED — VChart's update pipeline
 *  crashes (`TypeError: Cannot convert undefined or null to object` at
 *  `Object.keys` inside `sX.onBind`) when the seriesField group set changes
 *  between renders (e.g. a refetch returns an empty array for one series).
 *  See GH issue #1. Appear-only is safe; data updates just snap. */
export const ANIMATION = {
  animation: true,
  animationAppear: { duration: 800, easing: "quadOut" },
}
