import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { motion } from "framer-motion"
import { ArrowRight } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Sparkline } from "@/components/charts/sparkline"

const INDICES = [
  { symbol: "SPY", name: "S&P 500" },
  { symbol: "QQQ", name: "Nasdaq 100" },
  { symbol: "DIA", name: "Dow 30" },
]

interface SeriesPoint {
  time: string
  value: number
}

interface MoverRow {
  symbol: string
  name: string
  changePercent: number
}
interface Movers {
  gainers: MoverRow[]
  losers: MoverRow[]
}

const UP = "#10b981"
const DOWN = "#94a3b8"

function isCandle(c: unknown): c is { date: string; close: number } {
  if (typeof c !== "object" || c === null) return false
  const row = c as Record<string, unknown>
  return typeof row.date === "string" && typeof row.close === "number"
}

function useIndexSeries(symbol: string) {
  return useQuery<SeriesPoint[]>({
    queryKey: ["market-index", symbol, "6mo"],
    queryFn: async () => {
      const res = await fetch(`/api/yf/history?symbol=${symbol}&range=6mo&interval=1d`)
      if (!res.ok) return []
      const json: unknown = await res.json()
      if (!Array.isArray(json)) return []
      return json.filter(isCandle).map((c) => ({ time: c.date, value: c.close }))
    },
    staleTime: 5 * 60_000,
    refetchInterval: 60_000,
    retry: 1,
  })
}

function IndexCard({ symbol, name }: { symbol: string; name: string }) {
  const { data, isLoading } = useIndexSeries(symbol)
  const series = data ?? []
  const last = series.at(-1)?.value
  const prev = series.at(-2)?.value
  const change = last && prev ? last - prev : 0
  const changePct = prev ? (change / prev) * 100 : 0
  const up = change >= 0

  return (
    <Card>
      <CardContent className="flex items-center justify-between gap-4 p-5">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-gray-900">{name}</p>
          <p className="text-xs text-gray-400">{symbol}</p>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-xl font-bold tabular-nums text-gray-900">
              {last != null ? `$${last.toFixed(2)}` : "—"}
            </span>
            <Badge variant="secondary" className={up ? "text-emerald-600" : "text-muted-foreground"}>
              {up ? "+" : ""}{changePct.toFixed(2)}%
            </Badge>
          </div>
        </div>
        <div className="h-12 w-28 shrink-0">
          {isLoading ? (
            <Skeleton className="h-full w-full rounded-md" />
          ) : (
            <Sparkline data={series} color={up ? UP : DOWN} height={48} />
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function MoversCard() {
  const { data, isLoading } = useQuery<Movers | null>({
    queryKey: ["movers", 5],
    queryFn: async () => {
      const res = await fetch("/api/screener?mode=movers&limit=5")
      if (!res.ok) return null
      const json: unknown = await res.json()
      if (typeof json !== "object" || json === null) return null
      return json as Movers
    },
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: 1,
  })

  const renderList = (rows: MoverRow[] | undefined, positive: boolean) => (
    <div className="space-y-1">
      {(rows ?? []).slice(0, 5).map((r) => (
        <div key={r.symbol} className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-gray-100">
          <div className="min-w-0">
            <span className="text-sm font-medium text-gray-900">{r.symbol}</span>
            <span className="ml-2 truncate text-xs text-gray-400">{r.name}</span>
          </div>
          <span className={`text-sm font-medium tabular-nums ${positive ? "text-emerald-600" : "text-muted-foreground"}`}>
            {positive ? "+" : ""}{r.changePercent.toFixed(2)}%
          </span>
        </div>
      ))}
      {!rows?.length && !isLoading && (
        <p className="px-2 py-4 text-xs text-gray-400">No data</p>
      )}
    </div>
  )

  return (
    <Card>
      <CardContent className="p-5">
        <p className="mb-3 text-sm font-medium text-gray-900">Top Movers</p>
        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-40 rounded-md" />
            <Skeleton className="h-40 rounded-md" />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-400">Gainers</p>
              {renderList(data?.gainers, true)}
            </div>
            <div>
              <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-400">Losers</p>
              {renderList(data?.losers, false)}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function MarketPricesSection() {
  return (
    <motion.section
      id="prices"
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.5 }}
      className="bg-gray-50 py-20 md:py-28 scroll-mt-16"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="mb-8">
          <h2 className="text-3xl md:text-4xl font-bold text-gray-900 tracking-tight mb-1">
            Live Prices
          </h2>
          <p className="text-sm text-gray-400">Real-time market data, refreshed automatically.</p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {INDICES.map((i) => (
            <IndexCard key={i.symbol} symbol={i.symbol} name={i.name} />
          ))}
        </div>

        <div className="mt-4">
          <MoversCard />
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
