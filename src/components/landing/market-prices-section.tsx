import { useEffect, useRef, useState } from "react"
import { Link } from "@tanstack/react-router"
import { motion } from "framer-motion"
import { ArrowRight } from "lucide-react"

export function MarketPricesSection() {
  const marketRef = useRef<HTMLDivElement>(null)
  const screenerRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => { setMounted(true) }, [])

  useEffect(() => {
    if (!mounted || !marketRef.current) return
    marketRef.current.innerHTML = ""
    const script = document.createElement("script")
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js"
    script.type = "text/javascript"
    script.async = true
    script.innerHTML = JSON.stringify({
      symbols: [
        { proName: "FOREXCOM:SPXUSD", title: "S&P 500" },
        { proName: "FOREXCOM:NSXUSD", title: "US 100" },
        { proName: "FOREXCOM:DJI", title: "DOW 30" },
      ],
      colorTheme: "light",
      isTransparent: true,
      showSymbolLogo: true,
      width: "100%",
      height: "100%",
      locale: "en",
    })
    marketRef.current.appendChild(script)
  }, [mounted])

  useEffect(() => {
    if (!mounted || !screenerRef.current) return
    screenerRef.current.innerHTML = ""
    const script = document.createElement("script")
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-screener.js"
    script.type = "text/javascript"
    script.async = true
    script.innerHTML = JSON.stringify({
      width: "100%",
      height: "500",
      defaultColumn: "overview",
      defaultScreen: "most_capitalized",
      market: "america",
      showToolbar: true,
      colorTheme: "light",
      locale: "en",
      isTransparent: true,
    })
    screenerRef.current.appendChild(script)
  }, [mounted])

  return (
    <motion.section
      id="prices"
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.5 }}
      className="bg-gray-50 py-20 md:py-28"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="mb-8">
          <h2 className="text-3xl md:text-4xl font-bold text-gray-900 tracking-tight mb-1">
            Live Prices
          </h2>
          <p className="text-sm text-gray-400">
            Real-time data powered by TradingView.
          </p>
        </div>

        <div className="mb-8 rounded-xl overflow-hidden">
          <div className="tradingview-widget-container" style={{ height: "200px", width: "100%" }}>
            {mounted ? (
              <div ref={marketRef} style={{ height: "100%", width: "100%" }} />
            ) : (
              <div className="h-[200px] flex items-center justify-center bg-white rounded-xl border border-gray-100">
                <div className="text-sm text-gray-300 animate-shimmer">Loading market overview...</div>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl overflow-hidden" style={{ maxHeight: "500px" }}>
          <div className="tradingview-widget-container" style={{ height: "500px", width: "100%" }}>
            {mounted ? (
              <div ref={screenerRef} style={{ height: "100%", width: "100%" }} />
            ) : (
              <div className="h-[500px] flex items-center justify-center bg-white rounded-xl border border-gray-100">
                <div className="text-sm text-gray-300 animate-shimmer">Loading stock screener...</div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 text-center">
          <Link
            to="/signup"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-600 hover:text-emerald-700 transition-colors"
          >
            Track your own portfolio
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </motion.section>
  )
}
