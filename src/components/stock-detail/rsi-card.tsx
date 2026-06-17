import { useEffect, useRef } from "react"
import { isGoApiEnabled, goApiBaseUrl } from "@/lib/go-api"

interface RsiCardProps {
  symbol: string
  period?: number
}

/**
 * RSI card rendered server-side by the Go service and swapped in via HTMX.
 * The Go endpoint (/api/rsi) returns a self-contained HTML fragment, so this
 * component just hosts the hx-* attributes and a loading placeholder — no
 * client fetch, no JSON, no Recharts.
 */
export function RsiCard({ symbol, period = 14 }: RsiCardProps) {
  const ref = useRef<HTMLDivElement>(null)
  const enabled = isGoApiEnabled()
  const base = goApiBaseUrl()
  const url = base
    ? `${base}/api/rsi?symbol=${encodeURIComponent(symbol.toUpperCase())}&period=${period}`
    : ""

  useEffect(() => {
    if (!enabled || !url) return
    const el = ref.current
    if (!el) return
    // Set hx-* imperatively (TS-safe); HTMX swaps the server fragment in.
    el.setAttribute("hx-get", url)
    el.setAttribute("hx-trigger", "load")
    el.setAttribute("hx-swap", "innerHTML")
    const htmx = (window as unknown as { htmx?: { process?: (el: HTMLElement) => void } }).htmx
    htmx?.process?.(el)
  }, [enabled, url])

  if (!enabled) return null

  return (
    <div ref={ref} className="rounded-xl border bg-card text-card-foreground">
      <div className="flex h-[150px] items-center justify-center text-sm text-muted-foreground animate-pulse">
        Loading RSI…
      </div>
    </div>
  )
}
