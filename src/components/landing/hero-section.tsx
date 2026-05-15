import { useEffect, useRef, useState } from "react"
import { Link } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"

export function HeroSection() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => { setMounted(true) }, [])

  useEffect(() => {
    if (!mounted || !containerRef.current) return
    containerRef.current.innerHTML = ""
    const script = document.createElement("script")
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js"
    script.type = "text/javascript"
    script.async = true
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: "AMEX:SPY",
      interval: "D",
      timezone: "Etc/UTC",
      theme: "light",
      style: "1",
      locale: "en",
      enable_publishing: false,
      allow_symbol_change: true,
      calendar: false,
      hide_top_toolbar: false,
      hide_legend: false,
      save_image: false,
      support_host: "https://www.tradingview.com",
    })
    containerRef.current.appendChild(script)
  }, [mounted])

  return (
    <section className="pt-24 pb-16 md:pt-32 md:pb-24 bg-white">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="max-w-2xl mb-10">
          <div className="inline-flex items-center gap-2 mb-4 px-3 py-1 rounded-full bg-amber-50 border border-amber-200">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            <span className="text-xs font-medium text-amber-700">Live Market Data</span>
          </div>
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-gray-900 tracking-tight leading-tight mb-6">
            Smarter Trading{" "}
            <span className="text-emerald-500">Starts Here</span>
          </h1>
          <p className="text-lg md:text-xl text-gray-500 mb-8 leading-relaxed">
            Track stocks, set custom alerts, and analyze markets in real-time
            with a professional-grade dashboard.
          </p>
          <div className="flex items-center gap-3">
            <Link to="/signup">
              <Button
                size="lg"
                className="bg-emerald-500 hover:bg-emerald-600 text-white text-base px-6 h-11 rounded-lg"
              >
                Get Started Free
              </Button>
            </Link>
            <a href="#features">
              <Button
                variant="outline"
                size="lg"
                className="text-gray-600 text-base px-6 h-11 rounded-lg border-gray-200 hover:bg-gray-50"
              >
                Learn More
              </Button>
            </a>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
          {mounted ? (
            <div className="tradingview-widget-container" style={{ height: "420px", width: "100%" }}>
              <div ref={containerRef} style={{ height: "calc(100% - 32px)", width: "100%" }} />
              <div className="tradingview-widget-copyright">
                <a href="https://www.tradingview.com/" rel="noreferrer noopener nofollow" target="_blank">
                  <span className="blue-text">Track all markets on TradingView</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="h-[420px] flex items-center justify-center">
              <span className="text-gray-400 text-sm">Loading chart...</span>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
