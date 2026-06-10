import { motion } from "framer-motion"
import { useState } from "react"

// Real brand marks pulled from DuckDuckGo's icon service (reliable, returns each
// company's actual favicon). Clearbit's logo API was discontinued and no longer resolves.
const ICON = (domain: string) => `https://icons.duckduckgo.com/ip3/${domain}.ico`

const PROVIDERS = [
  { name: "Finnhub",        desc: "Real-time quotes",    logo: ICON("finnhub.io"),                abbr: "FH" },
  { name: "Yahoo Finance",  desc: "Historical charts",   logo: ICON("yahoo.com"),                 abbr: "YF" },
  { name: "FMP",            desc: "Fundamental data",    logo: ICON("financialmodelingprep.com"), abbr: "FM" },
  { name: "TradingView",    desc: "Advanced charts",     logo: ICON("tradingview.com"),           abbr: "TV" },
  { name: "SEC EDGAR",      desc: "Filings & reports",   logo: ICON("sec.gov"),                   abbr: "SE" },
  { name: "FRED",           desc: "Economic data",       logo: ICON("stlouisfed.org"),            abbr: "FR" },
]

function ProviderLogo({ logo, abbr }: { logo: string; abbr: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center text-[10px] font-bold text-gray-500 shrink-0">
        {abbr}
      </div>
    )
  }
  return (
    <img
      src={logo}
      alt=""
      width={32}
      height={32}
      className="w-8 h-8 rounded-lg object-contain shrink-0 bg-white"
      onError={() => setFailed(true)}
    />
  )
}

export function LogoCloudSection() {
  return (
    <motion.section
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5 }}
      className="bg-white py-14 border-y border-gray-100"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <p className="text-center text-xs text-gray-400 uppercase tracking-widest font-semibold mb-8">
          Powered by trusted data sources
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 md:gap-4">
          {PROVIDERS.map((p) => (
            <div
              key={p.name}
              className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl border border-gray-100 bg-gray-50 hover:bg-white hover:shadow-sm hover:border-gray-200 hover:scale-105 transition-all duration-200"
            >
              <ProviderLogo logo={p.logo} abbr={p.abbr} />
              <div>
                <span className="block text-sm font-semibold text-gray-800">{p.name}</span>
                <span className="block text-[10px] text-gray-400 leading-tight">{p.desc}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </motion.section>
  )
}
