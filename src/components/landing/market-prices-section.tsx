import { useEffect, useState, useRef } from "react"

interface StockQuote {
  symbol: string
  price: number
  change: number
  changePercent: number
}

const SYMBOLS = ["AAPL", "MSFT", "GOOGL", "AMZN", "NVDA", "TSLA", "META", "JPM"]

export function MarketPricesSection() {
  const [quotes, setQuotes] = useState<StockQuote[]>([])
  const [loading, setLoading] = useState(true)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    let staleData: StockQuote[] = []

    async function fetchPrices() {
      try {
        const res = await fetch(`/api/quotes?symbols=${SYMBOLS.join(",")}`)
        if (!res.ok) return
        const data = await res.json()
        const list = SYMBOLS.map((s) => data[s]).filter(Boolean) as StockQuote[]
        if (list.length > 0) {
          staleData = list
          if (mountedRef.current) {
            setQuotes(list)
            setLastUpdated(new Date())
          }
        }
      } catch {
        if (staleData.length > 0 && mountedRef.current) {
          setQuotes(staleData)
        }
      } finally {
        if (mountedRef.current) setLoading(false)
      }
    }

    fetchPrices()
    const interval = setInterval(fetchPrices, 30_000)
    return () => {
      mountedRef.current = false
      clearInterval(interval)
    }
  }, [])

  function formatTime(d: Date) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
  }

  return (
    <section id="prices" className="bg-white py-20 md:py-28">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between mb-10 gap-2">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold text-gray-900 mb-2">
              Live Market Prices
            </h2>
            <p className="text-gray-400">
              Real-time quotes powered by market data feeds.
            </p>
          </div>
          {lastUpdated && (
            <span className="text-xs text-gray-400 shrink-0">
              Updated {formatTime(lastUpdated)}
            </span>
          )}
        </div>

        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="text-left text-xs font-medium text-gray-400 uppercase tracking-wider px-4 py-3">
                    Symbol
                  </th>
                  <th className="text-right text-xs font-medium text-gray-400 uppercase tracking-wider px-4 py-3">
                    Price
                  </th>
                  <th className="text-right text-xs font-medium text-gray-400 uppercase tracking-wider px-4 py-3">
                    Change
                  </th>
                  <th className="text-right text-xs font-medium text-gray-400 uppercase tracking-wider px-4 py-3 hidden sm:table-cell">
                    Change %
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  SYMBOLS.map((s) => (
                    <tr key={s} className="border-b border-gray-50 last:border-0">
                      <td className="px-4 py-3 text-sm text-gray-900 font-medium">{s}</td>
                      <td className="px-4 py-3 text-right text-sm text-gray-300">—</td>
                      <td className="px-4 py-3 text-right text-sm text-gray-300">—</td>
                      <td className="px-4 py-3 text-right text-sm text-gray-300 hidden sm:table-cell">—</td>
                    </tr>
                  ))
                ) : quotes.length > 0 ? (
                  quotes.map((q) => {
                    const positive = q.change >= 0
                    return (
                      <tr key={q.symbol} className="border-b border-gray-50 last:border-0 hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3 text-sm text-gray-900 font-medium">{q.symbol}</td>
                        <td className="px-4 py-3 text-right text-sm text-gray-900 font-medium">
                          ${q.price?.toFixed(2)}
                        </td>
                        <td className={`px-4 py-3 text-right text-sm font-medium ${positive ? "text-emerald-500" : "text-red-500"}`}>
                          {positive ? "+" : ""}{q.change?.toFixed(2)}
                        </td>
                        <td className={`px-4 py-3 text-right text-sm font-medium hidden sm:table-cell ${positive ? "text-emerald-500" : "text-red-500"}`}>
                          {positive ? "+" : ""}{q.changePercent?.toFixed(2)}%
                        </td>
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-400">
                      Unable to load prices
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  )
}
