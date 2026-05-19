import { motion } from "framer-motion"
import { Bell, Sparkles, PieChart } from "lucide-react"
import { Badge } from "@/components/ui/badge"

const fadeInUp = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-80px" },
  transition: { duration: 0.5 },
}

const stagger = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
}

export function FeaturesSection() {
  return (
    <section id="features">
      <div className="bg-gray-50 py-20 md:py-28">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12 md:gap-16 items-center">
            <motion.div {...fadeInUp}>
              <div className="inline-flex items-center gap-2 mb-4">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 flex items-center justify-center">
                  <Bell className="h-5 w-5 text-emerald-500" />
                </div>
                <span className="text-sm font-medium text-emerald-600">Smart Alerts</span>
              </div>
              <h2 className="text-2xl md:text-3xl font-bold text-gray-900 mb-4">
                Never miss a market move
              </h2>
              <p className="text-gray-500 leading-relaxed">
                Set custom price alerts and volume spike notifications. Get notified instantly
                via in-app, email, or push notifications so you always stay ahead of the market.
              </p>
            </motion.div>
            <motion.div {...fadeInUp} transition={{ duration: 0.5, delay: 0.15 }}>
               <motion.div
                 whileHover={{ y: -4, boxShadow: "0 10px 30px rgba(0,0,0,0.08)" }}
                 transition={{ type: "spring", stiffness: 300 }}
                 className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm cursor-default"
               >
                 <div className="space-y-4">
                   {[
                     { symbol: "AAPL", name: "Apple Inc.", trigger: "Price above $180.00", status: "active" },
                     { symbol: "NVDA", name: "NVIDIA Corp.", trigger: "Volume spike +200%", status: "triggered" },
                     { symbol: "TSLA", name: "Tesla Inc.", trigger: "Price below $240.00", status: "active" },
                   ].map((alert, i) => (
                     <motion.div
                       key={alert.symbol}
                       {...stagger}
                       transition={{ duration: 0.4, delay: 0.3 + i * 0.1 }}
                       className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0 rounded px-1 -mx-1"
                     >
                      <div>
                        <div className="text-sm font-medium text-gray-900">{alert.symbol}</div>
                        <div className="text-xs text-gray-400">{alert.trigger}</div>
                      </div>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        alert.status === "triggered"
                          ? "bg-amber-50 text-amber-600 border border-amber-200"
                          : "bg-emerald-50 text-emerald-600 border border-emerald-200"
                      }`}>
                        {alert.status === "triggered" ? "Triggered" : "Active"}
                      </span>
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            </motion.div>
          </div>
        </div>
      </div>

      <div className="bg-white py-20 md:py-28">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12 md:gap-16 items-center">
            <motion.div
              {...fadeInUp}
              className="order-2 md:order-1"
            >
               <motion.div
                 whileHover={{ y: -4, boxShadow: "0 10px 30px rgba(0,0,0,0.08)" }}
                 transition={{ type: "spring", stiffness: 300 }}
                 className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm cursor-default"
               >
                 <div className="space-y-3">
                   <div className="flex justify-between items-center mb-4">
                     <span className="text-xs text-gray-400 uppercase tracking-wider font-medium">Portfolio</span>
                     <span className="text-xs text-emerald-500 font-semibold">+$1,240.50 (2.4%)</span>
                   </div>
                   {[
                     { symbol: "AAPL", shares: "10 shares", value: "$2,982.10", change: "+1.2%" },
                     { symbol: "MSFT", shares: "5 shares", value: "$2,047.15", change: "+0.8%" },
                     { symbol: "NVDA", shares: "8 shares", value: "$3,276.24", change: "+3.1%" },
                     { symbol: "GOOGL", shares: "3 shares", value: "$1,794.00", change: "-0.4%" },
                   ].map((pos, i) => (
                     <motion.div
                       key={pos.symbol}
                       {...stagger}
                       transition={{ duration: 0.4, delay: 0.2 + i * 0.08 }}
                       className="flex items-center justify-between py-2 rounded px-1 -mx-1"
                     >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center text-xs font-bold text-emerald-600">
                          {pos.symbol.slice(0, 2)}
                        </div>
                        <div>
                          <div className="text-sm text-gray-900">{pos.symbol}</div>
                          <div className="text-xs text-gray-400">{pos.shares}</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm text-gray-900">{pos.value}</div>
                        <div className={`text-xs font-medium ${pos.change.startsWith("+") ? "text-emerald-500" : "text-red-500"}`}>
                          {pos.change}
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            </motion.div>
            <motion.div {...fadeInUp} transition={{ duration: 0.5, delay: 0.1 }} className="order-1 md:order-2">
              <div className="inline-flex items-center gap-2 mb-4">
                <div className="w-9 h-9 rounded-lg bg-amber-50 flex items-center justify-center">
                  <PieChart className="h-5 w-5 text-amber-500" />
                </div>
                <span className="text-sm font-medium text-amber-600">Portfolio</span>
              </div>
              <h2 className="text-2xl md:text-3xl font-bold text-gray-900 mb-4">
                Track everything in one place
              </h2>
              <p className="text-gray-500 leading-relaxed">
                Monitor all your stock positions with real-time P&L, allocation charts, and
                performance metrics in a unified dashboard.
              </p>
            </motion.div>
          </div>
        </div>
      </div>

      <div className="bg-gray-50 py-20 md:py-28">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <motion.div {...fadeInUp} className="max-w-2xl">
            <div className="inline-flex items-center gap-2 mb-4">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 flex items-center justify-center">
                <Sparkles className="h-5 w-5 text-emerald-500" />
              </div>
              <Badge className="bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100">
                Coming Soon
              </Badge>
            </div>
            <h2 className="text-2xl md:text-3xl font-bold text-gray-900 mb-4">
              AI-powered market analysis
            </h2>
            <p className="text-gray-500 leading-relaxed">
              Let AI analyze market sentiment, breaking news, and technical indicators in
              real-time to surface actionable insights and give you the trading edge.
            </p>
          </motion.div>
        </div>
      </div>
    </section>
  )
}
