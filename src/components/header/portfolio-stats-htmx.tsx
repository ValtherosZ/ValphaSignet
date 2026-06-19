import { useEffect, useRef } from "react"
import { goApiBaseUrl, isGoApiEnabled } from "@/lib/go-api"

declare global {
  interface Window {
    htmx?: { process?: (el: HTMLElement) => void }
  }
}

/**
 * Component A (HTMX part) — Portfolio stats streamed directly from the Go
 * gateway as an HTML fragment, bypassing React's render cycle.
 *
 * HTMX/React DOM-isolation rule (the critical one for hybrid apps): React must
 * own NO children inside the hx-swap target. If it did, the next React re-render
 * (e.g. quote polling in the header) would reconcile the target back to its JSX
 * children and clobber the HTML HTMX swapped in. So the target div is rendered
 * EMPTY in React's vdom; HTMX is the sole writer of its innerHTML. React only
 * owns the stable wrapper element and never touches its contents.
 *
 * `hx-trigger="load, every 5s"` fires the first fetch immediately on mount (so
 * the empty target fills right away) and then refreshes every 5s. The Clerk JWT
 * is attached by the htmx:configRequest listener in __root.tsx.
 */
export function PortfolioStatsHtmx({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const enabled = isGoApiEnabled()
  const base = goApiBaseUrl()
  const url = base ? `${base}/api/portfolio-stats` : ""

  useEffect(() => {
    if (!enabled || !url || !ref.current) return
    const el = ref.current
    el.setAttribute("hx-get", url)
    el.setAttribute("hx-trigger", "load, every 5s")
    el.setAttribute("hx-swap", "innerHTML")
    window.htmx?.process?.(el)
  }, [enabled, url])

  if (!enabled) return null

  // Intentionally NO React children — HTMX owns this node's innerHTML entirely.
  return <div ref={ref} className={className} aria-label="Portfolio stats" aria-live="polite" />
}
