import { motion } from "framer-motion"

const PROVIDERS = [
  { name: "Finnhub", desc: "Real-time quotes" },
  { name: "Yahoo Finance", desc: "Historical charts" },
  { name: "FMP", desc: "Fundamental data" },
  { name: "TradingView", desc: "Advanced charts" },
]

export function LogoCloudSection() {
  return (
    <motion.section
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5 }}
      className="bg-white py-12 border-y border-gray-100"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <p className="text-center text-xs text-gray-400 uppercase tracking-widest font-semibold mb-6">
          Powered by trusted data sources
        </p>
        <div className="flex flex-wrap items-center justify-center gap-8 md:gap-12">
          {PROVIDERS.map((p) => (
            <div key={p.name} className="flex items-center gap-2 group">
              <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center text-[10px] font-bold text-gray-400 group-hover:bg-emerald-50 group-hover:text-emerald-600 transition-colors">
                {p.name.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <span className="text-sm font-semibold text-gray-600 group-hover:text-gray-900 transition-colors">{p.name}</span>
                <p className="text-[10px] text-gray-400">{p.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </motion.section>
  )
}
