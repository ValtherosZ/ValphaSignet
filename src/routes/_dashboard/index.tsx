import { createFileRoute, Link } from "@tanstack/react-router"
import { useState, useEffect, useCallback } from "react"
import { TrendingUp, DollarSign, Activity, Wallet, ArrowUpRight, ArrowDownRight } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { TradingViewWidget } from "@/components/trading-view-widget"
import { useWalletData } from "@/hooks/use-wallet-data"
import { useLivePrices } from "@/hooks/use-live-price"

export const Route = createFileRoute("/_dashboard/")({
  component: DashboardPage,
})

interface SectorData {
  sector: string
  avgChangePercent: number
  avgPe: number | null
  totalMarketCap: number
  stockCount: number
  topStocks: { symbol: string; name: string; changePercent: number }[]
}

interface MoverStock {
  symbol: string
  name: string
  price: number
  change: number
  changePercent: number
  marketCap: number | null
  pe: number | null
}

interface MarketData {
  sectors: SectorData[]
  gainers: MoverStock[]
  losers: MoverStock[]
}

function useMarketData() {
  const [data, setData] = useState<MarketData>({ sectors: [], gainers: [], losers: [] })
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const [sRes, mRes] = await Promise.allSettled([
        fetch("/api/screener?mode=sectors"),
        fetch("/api/screener?mode=movers&limit=5"),
      ])
      const sectors = sRes.status === "fulfilled" && sRes.value.ok ? (await sRes.value.json()).sectors || [] : []
      const movers = mRes.status === "fulfilled" && mRes.value.ok ? await mRes.value.json() : { gainers: [], losers: [] }
      setData({ sectors, gainers: movers.gainers || [], losers: movers.losers || [] })
    } catch {}
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])
  return { data, loading }
}

function DashboardPage() {
  const { positions, closedTrades, cash, loading, strategies, reload } = useWalletData()
  const symbols = positions.map((p) => p.symbol)
  const livePrices = useLivePrices(symbols)
  const { data: marketData, loading: marketLoading } = useMarketData()

  const [latestBalance, setLatestBalance] = useState<number | null>(null)

  useEffect(() => {
    const onFocus = () => reload()
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [reload])

  useEffect(() => {
    fetch("/api/assets?section=balances")
      .then((r) => r.json())
      .then((data) => {
        const entries = data.entries ?? []
        if (entries.length > 0) {
          const sorted = [...entries].sort((a: any, b: any) => b.date.localeCompare(a.date))
          setLatestBalance(sorted[0].balance)
        }
      })
      .catch(() => {})
  }, [loading])

  const invested = positions.reduce((sum, p) => sum + p.average_cost * p.quantity, 0)
  const unrealizedPnl = positions.reduce((sum, p) => {
    const price = livePrices[p.symbol] ?? p.average_cost
    return sum + (price - p.average_cost) * p.quantity
  }, 0)
  const calcTotal = cash + invested + unrealizedPnl
  const totalValue = latestBalance ?? calcTotal
  const totalChangePercent = invested > 0 ? (unrealizedPnl / invested) * 100 : 0

  const profitableCount = positions.filter((p) => {
    const price = livePrices[p.symbol] ?? p.average_cost
    return price > p.average_cost
  }).length

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Card key={i}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-4 rounded" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-8 w-32 mb-1" />
                <Skeleton className="h-3 w-20" />
              </CardContent>
            </Card>
          ))}
        </div>
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-32" />
          </CardHeader>
          <CardContent><Skeleton className="h-[400px]" /></CardContent>
        </Card>
        <div className="grid gap-6 lg:grid-cols-2">
          {[0, 1].map((i) => (
            <Card key={i}>
              <CardHeader>
                <Skeleton className="h-6 w-40" />
              </CardHeader>
              <CardContent><Skeleton className="h-48" /></CardContent>
            </Card>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Portfolio</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <p className="text-xs text-muted-foreground">
              {latestBalance != null ? (
                <span className={`flex items-center ${totalChangePercent >= 0 ? "text-green-600" : "text-red-600"}`}>
                  {totalChangePercent >= 0 ? <ArrowUpRight className="h-3 w-3 mr-1" /> : <ArrowDownRight className="h-3 w-3 mr-1" />}
                  {totalChangePercent >= 0 ? "+" : ""}{totalChangePercent.toFixed(2)}% unrealized · from balance log
                </span>
              ) : (
                <span className={`flex items-center ${unrealizedPnl >= 0 ? "text-green-600" : "text-red-600"}`}>
                  {unrealizedPnl >= 0 ? <ArrowUpRight className="h-3 w-3 mr-1" /> : <ArrowDownRight className="h-3 w-3 mr-1" />}
                  {unrealizedPnl >= 0 ? "+" : ""}{totalChangePercent.toFixed(2)}% unrealized
                </span>
              )}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Unrealized P&L</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${unrealizedPnl >= 0 ? "text-green-600" : "text-red-600"}`}>
              {unrealizedPnl >= 0 ? "+" : ""}${unrealizedPnl.toFixed(2)}
            </div>
            <p className="text-xs text-muted-foreground">
              <span className={unrealizedPnl >= 0 ? "text-green-600" : "text-red-600"}>
                Across {positions.length} position{positions.length !== 1 ? "s" : ""}
              </span>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Buying Power</CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${cash.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <p className="text-xs text-muted-foreground">Available cash</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Positions</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{positions.length}</div>
            <p className="text-xs text-muted-foreground">{profitableCount} profitable</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Market Chart</CardTitle>
          <CardDescription>Real-time market data powered by TradingView</CardDescription>
        </CardHeader>
        <CardContent>
          <TradingViewWidget />
        </CardContent>
      </Card>

      {marketLoading ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-3">
            <Skeleton className="h-6 w-40" />
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-24 rounded-lg" />
              ))}
            </div>
          </div>
          <div className="space-y-3">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-64 rounded-lg" />
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-lg font-semibold">Sector Performance</h3>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {marketData.sectors.map((s) => (
                <Card key={s.sector} className="overflow-hidden">
                  <CardContent className="p-4">
                    <div className="text-xs font-medium text-muted-foreground truncate mb-1">{s.sector}</div>
                    <div className={`text-lg font-bold ${s.avgChangePercent >= 0 ? "text-green-600" : "text-red-600"}`}>
                      {s.avgChangePercent >= 0 ? "+" : ""}{s.avgChangePercent.toFixed(2)}%
                    </div>
                    <div className="flex items-center justify-between mt-1">
                      <span className="text-xs text-muted-foreground">
                        P/E {s.avgPe != null ? s.avgPe.toFixed(1) : "—"}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {s.stockCount} stocks
                      </span>
                    </div>
                    <div className="mt-2 pt-2 border-t">
                      {s.topStocks.slice(0, 2).map((t) => (
                        <div key={t.symbol} className="flex items-center justify-between text-xs">
                          <span className="font-medium">{t.symbol}</span>
                          <span className={t.changePercent >= 0 ? "text-green-600" : "text-red-600"}>
                            {t.changePercent >= 0 ? "+" : ""}{t.changePercent.toFixed(1)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-semibold mb-3">Top Gainers</h3>
              <div className="space-y-2">
                {marketData.gainers.map((s) => (
                  <Link key={s.symbol} to={`/stock/${s.symbol}`} className="flex items-center justify-between p-2.5 rounded-lg hover:bg-accent transition-colors">
                    <div className="min-w-0">
                      <div className="font-medium text-sm">{s.symbol}</div>
                      <div className="text-xs text-muted-foreground truncate">{s.name}</div>
                    </div>
                    <div className="text-right shrink-0 ml-2">
                      <div className="text-sm font-medium">${s.price?.toFixed(2)}</div>
                      <div className="text-xs text-green-600 font-medium">+{s.changePercent?.toFixed(1)}%</div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
            <div>
              <h3 className="text-lg font-semibold mb-3">Top Losers</h3>
              <div className="space-y-2">
                {marketData.losers.map((s) => (
                  <Link key={s.symbol} to={`/stock/${s.symbol}`} className="flex items-center justify-between p-2.5 rounded-lg hover:bg-accent transition-colors">
                    <div className="min-w-0">
                      <div className="font-medium text-sm">{s.symbol}</div>
                      <div className="text-xs text-muted-foreground truncate">{s.name}</div>
                    </div>
                    <div className="text-right shrink-0 ml-2">
                      <div className="text-sm font-medium">${s.price?.toFixed(2)}</div>
                      <div className="text-xs text-red-600 font-medium">{s.changePercent?.toFixed(1)}%</div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Portfolio Holdings</CardTitle>
            <CardDescription>Your current stock positions</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Strategy</TableHead>
                  <TableHead>Shares</TableHead>
                  <TableHead>Entry</TableHead>
                  <TableHead>Current</TableHead>
                  <TableHead>P&L</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {positions.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                      No positions yet. <Link to="/wallet" className="underline">Go to Wallet</Link> to add one.
                    </TableCell>
                  </TableRow>
                ) : (
                  positions.map((pos) => {
                    const price = livePrices[pos.symbol] ?? pos.average_cost
                    const pnl = (price - pos.average_cost) * pos.quantity
                    const pnlPct = ((price - pos.average_cost) / pos.average_cost) * 100
                    const strategy = strategies.find((s) => s.id === pos.strategy_id)
                    return (
                      <TableRow key={pos.id}>
                        <TableCell>
                          <Link to={`/stock/${pos.symbol}`} className="font-medium hover:underline">{pos.symbol}</Link>
                        </TableCell>
                        <TableCell>
                          {strategy && (
                            <Badge variant="outline" className="gap-1 text-xs">
                              <span className={`h-2 w-2 rounded-full ${strategy.color}`} />
                              {strategy.name}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>{pos.quantity}</TableCell>
                        <TableCell>${pos.average_cost.toFixed(2)}</TableCell>
                        <TableCell className="font-medium">${price.toFixed(2)}</TableCell>
                        <TableCell>
                          <div className={`flex items-center ${pnl >= 0 ? "text-green-600" : "text-red-600"}`}>
                            {pnl >= 0 ? <ArrowUpRight className="h-3 w-3 mr-1" /> : <ArrowDownRight className="h-3 w-3 mr-1" />}
                            ${Math.abs(pnl).toFixed(2)} ({pnlPct >= 0 ? "+" : ""}{pnlPct.toFixed(1)}%)
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-medium">${(price * pos.quantity).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Trades</CardTitle>
            <CardDescription>Your closed trading activity</CardDescription>
          </CardHeader>
          <CardContent>
            {closedTrades.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <p>No closed trades yet.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {closedTrades.slice(0, 5).map((trade) => {
                  const strategy = strategies.find((s) => s.id === trade.strategy_id)
                  return (
                    <div key={trade.id} className="flex items-center justify-between p-3 border rounded-lg">
                      <div className="flex items-center gap-3">
                        <Badge variant={trade.pnl >= 0 ? "default" : "destructive"}>
                          {trade.pnl >= 0 ? "WIN" : "LOSS"}
                        </Badge>
                        <div>
                          <div className="font-medium">{trade.symbol}</div>
                          <div className="text-sm text-muted-foreground">
                            {trade.quantity} shares @ ${trade.entry_price.toFixed(2)} → ${trade.exit_price.toFixed(2)}
                            {strategy && <span className="ml-2 text-xs">({strategy.name})</span>}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`text-sm font-medium ${trade.pnl >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {trade.pnl >= 0 ? "+" : ""}${trade.pnl.toFixed(2)}
                        </div>
                        <Badge variant="outline" className="text-xs">
                          {new Date(trade.closed_at).toLocaleDateString()}
                        </Badge>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
