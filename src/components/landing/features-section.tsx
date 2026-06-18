import { motion } from "framer-motion"
import { Bell, LineChart, Sparkles, ArrowUpRight, ArrowDownRight, TrendingUp, Check } from "lucide-react"

const fadeInUp = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.5 },
}

const ALERTS = [
  { symbol: "AAPL", trigger: "Price above $180.00", status: "active" as const, time: "2 min ago" },
  { symbol: "NVDA", trigger: "Volume spike +200%", status: "triggered" as const, time: "5 min ago" },
  { symbol: "TSLA", trigger: "Price below $240.00", status: "active" as const, time: "12 min ago" },
]

const POSITIONS = [
  { symbol: "AAPL", value: "$2,982.10", change: "+1.2%", positive: true, color: "bg-emerald-500", width: "28%" },
  { symbol: "MSFT", value: "$2,047.15", change: "+0.8%", positive: true, color: "bg-blue-500", width: "22%" },
  { symbol: "NVDA", value: "$3,276.24", change: "+3.1%", positive: true, color: "bg-amber-500", width: "30%" },
  { symbol: "GOOGL", value: "$1,794.00", change: "-0.4%", positive: false, color: "bg-purple-500", width: "20%" },
]

const ALERT_FEATURES = [
  "Price above / below thresholds",
  "Volume spike detection",
  "Daily performance summary",
]

const PORTFOLIO_POINTS = [
  "Real-time P&L tracking",
  "Cost basis & average price",
  "Allocation breakdown at a glance",
]

function MiniSparkline({ positive }: { positive: boolean }) {
  const color = positive ? "#10b981" : "#94a3b8"
  const points = positive
    ? "M0,24 L8,20 L16,22 L24,14 L32,16 L40,8 L48,10 L56,4"
    : "M0,4 L8,8 L16,6 L24,14 L32,12 L40,20 L48,18 L56,24"
  return (
    <svg width="56" height="28" viewBox="0 0 56 28" fill="none" className="shrink-0">
      <path d={points} stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function FeaturesSection() {
  return (
    <section id="features" className="scroll-mt-16">
      <div className="bg-white py-20 md:py-28">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <motion.div {...fadeInUp} className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 tracking-tight mb-3">
              Everything you need to track your portfolio
            </h2>
            <p className="text-gray-500 text-lg max-w-xl mx-auto">
              Live quotes, smart alerts, and real-time P&L in one clean dashboard.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-stretch">
            <motion.div {...fadeInUp} className="bg-white rounded-2xl p-6 shadow-lg shadow-gray-100 border border-gray-100 hover:-translate-y-1 hover:shadow-xl transition-all duration-300 h-full flex flex-col">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center mb-4">
                <Bell className="h-5 w-5 text-emerald-600" />
              </div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">Smart Alerts</h3>
              <div className="flex-1">
                <p className="text-sm text-gray-500 leading-relaxed mb-3">
                  Set price thresholds and volume alerts on any stock. Get notified in-app the moment they trigger.
                </p>
                <ul className="space-y-1.5 mb-5">
                  {ALERT_FEATURES.map((p) => (
                    <li key={p} className="flex items-center gap-2 text-xs text-gray-500">
                      <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="divide-y divide-gray-100 mt-auto">
                {ALERTS.map((a) => (
                  <div key={a.symbol} className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0">
                    <div>
                      <span className="text-sm font-medium text-gray-900">{a.symbol}</span>
                      <p className="text-xs text-gray-400">{a.trigger}</p>
                      <p className="text-[10px] text-gray-300">{a.time}</p>
                    </div>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                      a.status === "triggered"
                        ? "bg-amber-50 text-amber-600"
                        : "bg-emerald-50 text-emerald-600"
                    }`}>
                      {a.status === "triggered" ? "Triggered" : "Active"}
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>

            <motion.div {...fadeInUp} transition={{ duration: 0.5, delay: 0.1 }} className="bg-white rounded-2xl p-6 shadow-lg shadow-gray-100 border border-gray-100 hover:-translate-y-1 hover:shadow-xl transition-all duration-300 h-full flex flex-col">
              <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center mb-4">
                <LineChart className="h-5 w-5 text-amber-600" />
              </div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">Live Portfolio</h3>
              <div className="flex-1">
                <p className="text-sm text-gray-500 leading-relaxed mb-3">
                  Add positions, track cost basis and P&L in real-time. All numbers update as markets move.
                </p>
                <ul className="space-y-1.5">
                  {PORTFOLIO_POINTS.map((p) => (
                    <li key={p} className="flex items-center gap-2 text-xs text-gray-500">
                      <Check className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-auto">
                <div className="bg-gray-50 rounded-lg p-3 mb-3 mt-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-gray-400">Total Value</span>
                    <span className="text-sm font-bold text-gray-900">$10,299.49</span>
                  </div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs text-emerald-600 font-medium">+$1,240.50 (2.4%)</span>
                  </div>
                  <div className="flex h-2 rounded-full overflow-hidden gap-0.5">
                    {POSITIONS.map((p) => (
                      <div key={p.symbol} className={`${p.color} rounded-full`} style={{ width: p.width }} />
                    ))}
                  </div>
                  <div className="flex gap-3 mt-1.5">
                    {POSITIONS.map((p) => (
                      <span key={p.symbol} className="flex items-center gap-1 text-[10px] text-gray-400">
                        <span className={`w-1.5 h-1.5 rounded-full ${p.color}`} />
                        {p.symbol}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="divide-y divide-gray-100">
                  {POSITIONS.map((p) => (
                    <div key={p.symbol} className="flex items-center justify-between py-2 first:pt-0 last:pb-0">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-gray-100 flex items-center justify-center text-[9px] font-bold text-gray-600">
                          {p.symbol.slice(0, 2)}
                        </div>
                        <span className="text-sm font-medium text-gray-900">{p.symbol}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <MiniSparkline positive={p.positive} />
                        <div className="text-right">
                          <div className="text-sm font-medium text-gray-900">{p.value}</div>
                          <div className={`text-xs font-semibold flex items-center justify-end gap-0.5 ${p.positive ? "text-emerald-600" : "text-muted-foreground"}`}>
                            {p.positive ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                            {p.change}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>

            <motion.div {...fadeInUp} transition={{ duration: 0.5, delay: 0.2 }} className="relative rounded-2xl p-6 bg-gradient-to-br from-gray-900 to-gray-950 border border-gray-800 hover:-translate-y-1 hover:shadow-xl transition-all duration-300 overflow-hidden h-full flex flex-col">
              <div className="absolute top-0 right-0 w-20 h-20 bg-emerald-500/5 rounded-full blur-2xl" />
              <div className="relative flex flex-col h-full">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center mb-4">
                  <Sparkles className="h-5 w-5 text-emerald-400" />
                </div>
                <div className="flex items-center gap-2 mb-2">
                  <h3 className="text-lg font-bold text-white">AI Analysis</h3>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400">
                    Coming Soon
                  </span>
                </div>
                <div className="flex-1">
                  <p className="text-sm text-gray-400 leading-relaxed mb-3">
                    Sentiment analysis, breaking news signals, and technical indicators processed in real-time to surface what matters.
                  </p>
                  <ul className="space-y-1.5">
                    {["Sentiment analysis from news", "Technical indicator signals", "Real-time market insights"].map((p) => (
                      <li key={p} className="flex items-center gap-2 text-xs text-gray-500">
                        <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        {p}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-auto flex items-center gap-2 text-emerald-400 text-sm font-medium">
                  <TrendingUp className="h-4 w-4" />
                  <span>On the roadmap</span>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  )
}
