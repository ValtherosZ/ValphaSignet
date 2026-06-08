import { Link } from "@tanstack/react-router"
import { motion } from "framer-motion"
import { Button } from "@/components/ui/button"
import { useTradingViewWidget } from "@/hooks/use-tradingview-widget"

export function HeroSection() {
  const { containerRef, mounted } = useTradingViewWidget({
    scriptSrc: "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js",
    widgetConfig: {
      autosize: true,
      symbol: "AMEX:SPY",
      interval: "D",
      timezone: "Etc/UTC",
      theme: "dark",
      style: "1",
      locale: "en",
      enable_publishing: false,
      allow_symbol_change: false,
      calendar: false,
      hide_top_toolbar: true,
      hide_legend: true,
      save_image: false,
      support_host: "https://www.tradingview.com",
    },
  })

  return (
    <section className="relative bg-[#0C0E14] overflow-hidden">
      {/* Full-height scrim keeps headline/CTA legible over the live chart */}
      <div className="absolute inset-0 z-10 pointer-events-none bg-gradient-to-b from-[#0C0E14] via-[#0C0E14]/85 to-[#0C0E14]/40" />
      <div className="absolute inset-0 z-10 pointer-events-none bg-gradient-to-r from-[#0C0E14] via-[#0C0E14]/60 to-transparent" />

      <div className="absolute inset-0 z-0">
        {mounted ? (
          <div className="tradingview-widget-container w-full h-full" style={{ minHeight: "600px" }}>
            <div ref={containerRef} style={{ height: "100%", width: "100%" }} />
          </div>
        ) : (
          <div className="w-full flex items-center justify-center bg-[#0C0E14]" style={{ minHeight: "600px" }}>
            <span className="text-gray-600 text-sm">Loading chart...</span>
          </div>
        )}
      </div>

      <div className="relative z-20">
        <div className="pt-32 pb-48 md:pt-40 md:pb-56 max-w-6xl mx-auto px-4 sm:px-6">
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-4xl md:text-6xl font-bold tracking-tight leading-[1.1] mb-5 max-w-2xl bg-gradient-to-r from-white via-white to-gray-400 bg-clip-text text-transparent"
          >
            Track your portfolio<br className="hidden md:block" /> like a professional
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="text-lg md:text-xl text-gray-400 mb-8 max-w-xl"
          >
            Live quotes, smart alerts, and real-time P&L — everything in one dashboard.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="flex flex-col sm:flex-row sm:items-center gap-4"
          >
            <Link to="/signup">
              <Button
                size="lg"
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-8 h-12 text-lg rounded-lg shadow-lg shadow-emerald-600/20"
              >
                Get Started Free
              </Button>
            </Link>
            <div className="flex items-center gap-6 text-sm text-gray-500">
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Free forever
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                No credit card
              </span>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  )
}
