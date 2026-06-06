import { useEffect, useRef, useState } from "react"

export function TickerBar() {
  const containerRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => { setMounted(true) }, [])

  useEffect(() => {
    if (!mounted || !containerRef.current) return
    containerRef.current.innerHTML = ""
    const script = document.createElement("script")
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js"
    script.type = "text/javascript"
    script.async = true
    script.innerHTML = JSON.stringify({
      symbols: [
        { proName: "FOREXCOM:SPXUSD", title: "S&P 500" },
        { proName: "FOREXCOM:NSXUSD", title: "US 100" },
        { proName: "FOREXCOM:DJI", title: "DOW 30" },
        { description: "AAPL", proName: "NASDAQ:AAPL" },
        { description: "MSFT", proName: "NASDAQ:MSFT" },
        { description: "GOOGL", proName: "NASDAQ:GOOGL" },
        { description: "AMZN", proName: "NASDAQ:AMZN" },
        { description: "NVDA", proName: "NASDAQ:NVDA" },
        { description: "TSLA", proName: "NASDAQ:TSLA" },
        { description: "META", proName: "NASDAQ:META" },
        { description: "JPM", proName: "NYSE:JPM" },
        { description: "AMD", proName: "NASDAQ:AMD" },
      ],
      colorTheme: "dark",
      isTransparent: true,
      displayMode: "adaptive",
      locale: "en",
    })
    containerRef.current.appendChild(script)
  }, [mounted])

  return (
    <div className="bg-[#0C0E14] pb-4">
      <div className="overflow-hidden">
        {mounted ? (
          <div ref={containerRef} className="tradingview-widget-container" />
        ) : (
          <div className="h-[60px] flex items-center justify-center">
            <span className="text-sm text-gray-600">Loading ticker...</span>
          </div>
        )}
      </div>
    </div>
  )
}
