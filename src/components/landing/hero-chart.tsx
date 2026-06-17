import { useMemo } from "react"
import { useQuery } from "@tanstack/react-query"
import { VChart, type ISpec } from "@visactor/react-vchart"

interface Point {
  time: string
  value: number
}

const EMPTY: Point[] = []

/**
 * Deterministic, gently-upward series used only if the live fetch fails,
 * so the hero never renders an empty/broken chart.
 */
function fallbackSeries(): Point[] {
  const points: Point[] = []
  let value = 380
  const dayMs = 24 * 60 * 60 * 1000
  const start = Date.now() - 120 * dayMs
  for (let i = 0; i < 120; i++) {
    value *= 1 + (Math.sin(i / 9) * 0.012 + 0.0035)
    const d = new Date(start + i * dayMs)
    points.push({
      time: d.toISOString().slice(0, 10),
      value: Math.round(value * 100) / 100,
    })
  }
  return points
}

function buildSpec(values: Point[]): ISpec {
  const spec = {
    type: "area",
    data: { id: "hero", values },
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
            { offset: 0, color: "#10b981", opacity: 0.3 },
            { offset: 1, color: "#10b981", opacity: 0 },
          ],
        },
      },
    },
    line: { style: { stroke: "#34d399", lineWidth: 2 } },
    axes: [{ visible: false }, { visible: false }],
    tooltip: { visible: false },
    crosshair: { visible: false },
    animation: true,
  }
  return spec as unknown as ISpec
}

export function HeroChart() {
  const { data } = useQuery<Point[]>({
    queryKey: ["hero-chart", "SPY", "1y"],
    queryFn: async () => {
      const res = await fetch("/api/yf/history?symbol=SPY&range=1y&interval=1d")
      if (!res.ok) return fallbackSeries()
      const json = await res.json()
      if (!Array.isArray(json) || json.length === 0) return fallbackSeries()
      return json
        .filter((c: unknown): c is { date: string; close: number } => {
          if (typeof c !== "object" || c === null) return false
          const row = c as Record<string, unknown>
          return typeof row.date === "string" && typeof row.close === "number"
        })
        .map((c) => ({ time: c.date, value: c.close }))
    },
    staleTime: 5 * 60_000,
    retry: 1,
  })

  const values = data ?? EMPTY
  const spec = useMemo(() => buildSpec(values), [values])

  // While loading (no data yet), render nothing — the dark hero background shows.
  if (!values.length) return null

  return (
    <div className="absolute inset-0">
      <VChart spec={spec} />
    </div>
  )
}
