import { useQuery } from "@tanstack/react-query"

const SYMBOLS = [
  "SPY", "QQQ", "DIA", "AAPL", "MSFT", "GOOGL", "AMZN",
  "NVDA", "TSLA", "META", "JPM", "AMD",
]

interface Quote {
  symbol: string
  price: number
  changePercent: number
}

function isQuote(v: unknown): v is Quote {
  if (typeof v !== "object" || v === null) return false
  const q = v as Record<string, unknown>
  return typeof q.price === "number" && typeof q.changePercent === "number"
}

export function TickerBar() {
  const { data } = useQuery<Record<string, unknown>>({
    queryKey: ["ticker", SYMBOLS.join(",")],
    queryFn: async () => {
      const res = await fetch(`/api/quotes?symbols=${SYMBOLS.join(",")}`)
      if (!res.ok) return {}
      return (await res.json()) as Record<string, unknown>
    },
    staleTime: 30_000,
    refetchInterval: 30_000,
    retry: 1,
  })

  const quotes = SYMBOLS.map((s) => data?.[s]).filter(isQuote)
  // Duplicate the list so the marquee can loop seamlessly.
  const items = quotes.length ? [...quotes, ...quotes] : []

  return (
    <div className="border-y border-white/5 bg-[#0C0E14] py-2 overflow-hidden">
      {items.length ? (
        <div className="flex w-max gap-8 whitespace-nowrap animate-ticker hover:[animation-play-state:paused]">
          {items.map((q, i) => {
            const up = q.changePercent >= 0
            return (
              <span key={`${q.symbol}-${i}`} className="inline-flex items-center gap-2 text-sm">
                <span className="font-medium text-gray-400">{q.symbol}</span>
                <span className="tabular-nums text-gray-200">
                  ${q.price.toFixed(2)}
                </span>
                <span className={up ? "text-emerald-400" : "text-muted-foreground"}>
                  {up ? "▲" : "▼"} {Math.abs(q.changePercent).toFixed(2)}%
                </span>
              </span>
            )
          })}
        </div>
      ) : (
        <div className="mx-auto h-5 w-2/3 animate-pulse rounded bg-white/5" />
      )}
    </div>
  )
}
