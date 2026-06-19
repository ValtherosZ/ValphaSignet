import { createFileRoute, Link } from "@tanstack/react-router"
import { useState, useEffect, useCallback } from "react"
import { TrendingUp, TrendingDown, DollarSign, Activity, Wallet, Briefcase, History, PieChart, ArrowUpRight, ArrowDownRight } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { MarketOverviewCard } from "@/components/dashboard/market-overview-card"
import { PortfolioBanner } from "@/components/dashboard/portfolio-banner"
import { BarChart } from "@/components/charts/bar-chart"
import { MarketCapCard } from "@/components/market-cap/market-cap-card"
import { RealizedPnlCard } from "@/components/dashboard/realized-pnl-card"
import { PerformanceSection } from "@/components/dashboard/performance-section"
import { ScatterCard } from "@/components/dashboard/scatter-card"
import { AllocationPieCard } from "@/components/dashboard/allocation-pie-card"
import { BoxPlotCard } from "@/components/dashboard/box-plot-card"
import { HistoricalAreaChart } from "@/components/dashboard/historical-area-chart"
import { PerformanceFactors } from "@/components/dashboard/performance-factors"
import { MarketCapTrend } from "@/components/dashboard/market-cap-trend"
import { useWalletData, useLivePricesFromContext } from "@/hooks/use-wallet-data"

export const Route = createFileRoute("/_dashboard/dashboard")({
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

const TILE = "col-span-1 md:col-span-6 lg:col-span-12"

function DashboardPage() {
  const { positions, closedTrades, cash, loading, strategies, reload } = useWalletData()
  const livePrices = useLivePricesFromContext()
  const { data: marketData, loading: marketLoading } = useMarketData()
  const sectors = marketData?.sectors || []
  const gainers = marketData?.gainers || []
  const losers = marketData?.losers || []

  useEffect(() => {
    const onFocus = () => reload()
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [reload])

  const invested = positions.reduce((sum, p) => {
    const price = livePrices[p.symbol] ?? p.average_cost
    return sum + price * p.quantity
  }, 0)
  const unrealizedPnl = positions.reduce((sum, p) => {
    const price = livePrices[p.symbol] ?? p.average_cost
    return sum + (price - p.average_cost) * p.quantity
  }, 0)
  // Total account value = available cash + current market value of all positions
  // (`invested` is the live market value, not cost basis).
  const totalValue = cash + invested
  // Cost basis = Σ(avgCost × qty). Return % must be P&L / cost basis (not market value).
  const costBasis = positions.reduce((sum, p) => sum + p.average_cost * p.quantity, 0)
  const totalChangePercent = costBasis > 0 ? (unrealizedPnl / costBasis) * 100 : 0

  const profitableCount = positions.filter((p) => {
    const price = livePrices[p.symbol] ?? p.average_cost
    return price > p.average_cost
  }).length

  if (loading) {
    return (
      <div className="dashboard-theme space-y-6 bg-background text-foreground min-h-[calc(100vh-7rem)]">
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
    // Bento layout: one 12-col grid (md:6, base:1) with varied tile spans.
    <div className="dashboard-theme grid grid-cols-1 gap-4 bg-background text-foreground min-h-[calc(100vh-7rem)] md:grid-cols-6 lg:grid-cols-12">
      {/* Banner */}
      <div className={TILE}>
        <PortfolioBanner
          totalValue={totalValue}
          unrealizedPnl={unrealizedPnl}
          changePercent={totalChangePercent}
          positionsCount={positions.length}
          className="h-full"
        />
      </div>

      {/* Stat tiles */}
      <div className="col-span-1 md:col-span-6 lg:col-span-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Portfolio</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="num text-xl md:text-2xl font-bold">${totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <p className="text-xs text-muted-foreground">
              <span className={`flex items-center ${unrealizedPnl >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
                {unrealizedPnl >= 0 ? <ArrowUpRight className="h-3 w-3 mr-1" /> : <ArrowDownRight className="h-3 w-3 mr-1" />}
                {totalChangePercent >= 0 ? "+" : ""}{totalChangePercent.toFixed(2)}% unrealized
              </span>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Unrealized P&L</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className={`num text-xl md:text-2xl font-bold ${unrealizedPnl >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
              {unrealizedPnl >= 0 ? "+" : ""}${unrealizedPnl.toFixed(2)}
            </div>
            <p className="text-xs text-muted-foreground">
              <span className={unrealizedPnl >= 0 ? "text-green-600" : "text-muted-foreground"}>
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
            <div className="num text-xl md:text-2xl font-bold">${cash.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <p className="text-xs text-muted-foreground">Available cash</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Positions</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="num text-xl md:text-2xl font-bold">{positions.length}</div>
            <p className="text-xs text-muted-foreground">{profitableCount} profitable</p>
          </CardContent>
        </Card>
      </div>

      {/* Market Overview (8) + Market Cap (4) */}
      <div className="col-span-1 md:col-span-6 lg:col-span-8">
        <MarketOverviewCard className="h-full" />
      </div>
      <div className="col-span-1 md:col-span-6 lg:col-span-4">
        <MarketCapCard symbol="AAPL" className="h-full" />
      </div>

      {/* Realized P&L (full width) */}
      <div className={TILE}>
        <RealizedPnlCard trades={closedTrades} className="h-full" />
      </div>

      {/* Performance: cumulative return (line) + monthly returns (bar) */}
      <div className={TILE}>
        <PerformanceSection className="h-full" />
      </div>

      {/* Scatter + Pie (half-width each) */}
      <div className="col-span-1 md:col-span-3 lg:col-span-6">
        <ScatterCard className="h-full" />
      </div>
      <div className="col-span-1 md:col-span-3 lg:col-span-6">
        <AllocationPieCard className="h-full" />
      </div>

      {/* Box plot (full width) */}
      <div className={TILE}>
        <BoxPlotCard className="h-full" />
      </div>

      {/* Sectors + Gainers + Losers */}
      {marketLoading ? (
        <>
          <div className="col-span-1 md:col-span-6 lg:col-span-6"><Skeleton className="h-64 w-full rounded-lg" /></div>
          <div className="col-span-1 md:col-span-3 lg:col-span-3"><Skeleton className="h-64 w-full rounded-lg" /></div>
          <div className="col-span-1 md:col-span-3 lg:col-span-3"><Skeleton className="h-64 w-full rounded-lg" /></div>
        </>
      ) : (
        <>
          <div className="col-span-1 md:col-span-6 lg:col-span-6">
            <Card className="h-full">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><PieChart className="h-4 w-4 text-orange-500" /> Sector Performance</CardTitle>
                <CardDescription>Average change % across sectors</CardDescription>
              </CardHeader>
              <CardContent>
                <BarChart
                  data={[...sectors]
                    .sort((a, b) => b.avgChangePercent - a.avgChangePercent)
                    .map((s) => ({ label: s.sector, value: s.avgChangePercent }))}
                  signed
                  valueSuffix="%"
                  height={Math.max(280, sectors.length * 28)}
                />
              </CardContent>
            </Card>
          </div>
          <div className="col-span-1 md:col-span-3 lg:col-span-3">
            <Card className="h-full">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><TrendingUp className="h-4 w-4 text-emerald-500" /> Top Gainers</CardTitle>
                <CardDescription>Biggest % advances</CardDescription>
              </CardHeader>
              <CardContent>
                <BarChart
                  data={gainers.map((g) => ({ label: g.symbol, value: g.changePercent }))}
                  color="var(--chart-2)"
                  valueSuffix="%"
                  height={Math.max(150, gainers.length * 30)}
                />
              </CardContent>
            </Card>
          </div>
          <div className="col-span-1 md:col-span-3 lg:col-span-3">
            <Card className="h-full">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><TrendingDown className="h-4 w-4 text-muted-foreground" /> Top Losers</CardTitle>
                <CardDescription>Biggest % declines</CardDescription>
              </CardHeader>
              <CardContent>
                <BarChart
                  data={losers.map((l) => ({ label: l.symbol, value: l.changePercent }))}
                  color="#94a3b8"
                  valueSuffix="%"
                  height={Math.max(150, losers.length * 30)}
                />
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* Holdings (8) + Recent Trades (4) */}
      <div className="col-span-1 md:col-span-6 lg:col-span-8">
        <Card className="h-full">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Briefcase className="h-4 w-4 text-orange-500" /> Portfolio Holdings</CardTitle>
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
                    const pnlPct = pos.average_cost > 0 ? ((price - pos.average_cost) / pos.average_cost) * 100 : 0
                    const strategy = strategies.find((s) => s.id === pos.strategy_id)
                    return (
                      <TableRow key={pos.id}>
                        <TableCell>
                          <Link to="/stock/$symbol" params={{ symbol: pos.symbol }} className="font-medium hover:underline">{pos.symbol}</Link>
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
                          <div className={`flex items-center ${pnl >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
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
      </div>
      <div className="col-span-1 md:col-span-6 lg:col-span-4">
        <Card className="h-full">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><History className="h-4 w-4 text-orange-500" /> Recent Trades</CardTitle>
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
                        <Badge variant={trade.pnl >= 0 ? "default" : "outline"}>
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
                        <div className={`text-sm font-medium ${trade.pnl >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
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

      {/* Go gateway-powered panels (Components C / D / E) */}
      <div className="col-span-1 md:col-span-6 lg:col-span-12 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <HistoricalAreaChart symbol={positions[0]?.symbol ?? "AAPL"} className="h-full" />
        <PerformanceFactors symbol={positions[0]?.symbol ?? "AAPL"} className="h-full" />
        <MarketCapTrend symbol={positions[0]?.symbol ?? "AAPL"} className="h-full" />
      </div>
    </div>
  )
}
