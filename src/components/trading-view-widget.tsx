import { useEffect, useRef, useState } from "react"
import * as themeStore from "@/lib/store/theme-store"

export function TradingViewWidget() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!mounted || !containerRef.current) return

    containerRef.current.innerHTML = ""

    const script = document.createElement("script")
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js"
    script.type = "text/javascript"
    script.async = true
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: "NASDAQ:AAPL",
      interval: "D",
      timezone: "Etc/UTC",
      theme: themeStore.getTheme() === "dark" ? "dark" : "light",
      style: "1",
      locale: "en",
      enable_publishing: false,
      allow_symbol_change: true,
      calendar: false,
      support_host: "https://www.tradingview.com",
    })

    containerRef.current.appendChild(script)
  }, [mounted])

  if (!mounted) {
    return (
      <div className="tradingview-widget-container" style={{ height: "400px", width: "100%" }}>
        <div style={{ height: "calc(100% - 32px", width: "100%" }} className="flex items-center justify-center bg-muted animate-pulse rounded-lg">
          <span className="text-muted-foreground text-sm">Loading chart...</span>
        </div>
      </div>
    )
  }

  return (
    <div className="tradingview-widget-container" style={{ height: "400px", width: "100%" }}>
      <div ref={containerRef} style={{ height: "calc(100% - 32px)", width: "100%" }} />
      <div className="tradingview-widget-copyright">
        <a href="https://www.tradingview.com/" rel="noreferrer noopener nofollow" target="_blank">
          <span className="blue-text">Track all markets on TradingView</span>
        </a>
      </div>
    </div>
  )
}
