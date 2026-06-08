import { useState, useMemo } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { TrendingUp, TrendingDown, Target, BarChart3, Activity, DollarSign, Brain, MessageSquare, ClipboardList, Globe, Download, Trophy, Flame, AlertTriangle, PieChart as PieIcon } from "lucide-react"
import { useWalletData, useLivePricesFromContext } from "@/hooks/use-wallet-data"
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar, Cell, PieChart, Pie, ReferenceLine } from "recharts"
import { HealthScoreCard } from "@/components/ai-insights/health-score-card"
import { AIChat } from "@/components/ai-insights/ai-chat"
import { TradeReview } from "@/components/ai-insights/trade-review"
import { MarketOutlook } from "@/components/ai-insights/market-outlook"

interface ClosedTrade {
  id: string
  symbol: string
  strategy_id: string | null
  entry_price: number
  exit_price: number
  quantity: number
  pnl: number
  pnl_percent: number
  closed_at: string
}

export const INITIAL_BALANCE = 0

type DateRange = "1D" | "7D" | "30D" | "90D" | "1Y" | "ALL"

function getDateFilter(range: DateRange): Date | null {
  const now = new Date()
  switch (range) {
    case "1D": return new Date(now.getFullYear(), now.getMonth(), now.getDate())
    case "7D": { const d = new Date(now); d.setDate(d.getDate() - 7); return d }
    case "30D": { const d = new Date(now); d.setDate(d.getDate() - 30); return d }
    case "90D": { const d = new Date(now); d.setDate(d.getDate() - 90); return d }
    case "1Y": { const d = new Date(now); d.setFullYear(d.getFullYear() - 1); return d }
    case "ALL": return null
  }
}

const dateRanges: { value: DateRange; label: string }[] = [
  { value: "1D", label: "Today" },
  { value: "7D", label: "7D" },
  { value: "30D", label: "30D" },
  { value: "90D", label: "90D" },
  { value: "1Y", label: "1Y" },
  { value: "ALL", label: "All Time" },
]

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#06b6d4", "#84cc16"]

function AnalyticsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Skeleton className="h-8 w-48 mb-1" />
          <Skeleton className="h-4 w-64" />
        </div>
        <div className="flex items-center gap-3">
          <div className="flex bg-muted rounded-lg p-0.5 gap-0.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-7 w-12 rounded" />
            ))}
          </div>
          <Skeleton className="h-7 w-24" />
        </div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="pt-6">
              <Skeleton className="h-4 w-24 mb-2" />
              <Skeleton className="h-8 w-32 mb-1" />
              <Skeleton className="h-3 w-20" />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="pt-6">
              <Skeleton className="h-4 w-24 mb-2" />
              <Skeleton className="h-8 w-32 mb-1" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader><Skeleton className="h-6 w-32" /></CardHeader>
        <CardContent><Skeleton className="h-[300px]" /></CardContent>
      </Card>
    </div>
  )
}

export function AnalyticsPage() {
  const { positions, strategies, closedTrades, cash, loading } = useWalletData()
  const livePrices = useLivePricesFromContext()
  const [dateRange, setDateRange] = useState<DateRange>("ALL")
  const [aiTab, setAiTab] = useState<string | null>(null)

  const allTrades = closedTrades as ClosedTrade[]

  const filteredTrades = useMemo(() => {
    const cutoff = getDateFilter(dateRange)
    if (!cutoff) return allTrades
    return allTrades.filter((t) => new Date(t.closed_at) >= cutoff)
  }, [allTrades, dateRange])

  const stats = useMemo(() => {
    const trades = filteredTrades
    if (trades.length === 0) {
      return {
        totalTrades: 0, winRate: 0, totalPnl: 0, avgWin: 0, avgLoss: 0,
        bestTrade: null as ClosedTrade | null, worstTrade: null as ClosedTrade | null,
        sharpeRatio: 0, maxDrawdown: 0, unrealizedPnl: 0, totalReturn: 0,
        profitFactor: 0, consecutiveWins: 0, consecutiveLosses: 0, maxConsecutiveWins: 0, maxConsecutiveLosses: 0,
      }
    }

    const wins = trades.filter((t) => t.pnl > 0)
    const losses = trades.filter((t) => t.pnl <= 0)
    const totalPnl = trades.reduce((sum, t) => sum + t.pnl, 0)
    const totalWins = wins.reduce((s, t) => s + t.pnl, 0)
    const totalLosses = Math.abs(losses.reduce((s, t) => s + t.pnl, 0))
    const avgWin = wins.length > 0 ? totalWins / wins.length : 0
    const avgLoss = losses.length > 0 ? totalLosses / losses.length : 0
    const profitFactor = totalLosses > 0 ? totalWins / totalLosses : totalWins > 0 ? Infinity : 0

    const bestTrade = trades.reduce((best, t) => t.pnl > (best?.pnl ?? -Infinity) ? t : best, trades[0])
    const worstTrade = trades.reduce((worst, t) => t.pnl < (worst?.pnl ?? Infinity) ? t : worst, trades[0])

    const unrealizedPnl = positions.reduce((sum, p) => {
      const price = livePrices[p.symbol] ?? p.average_cost
      return sum + (price - p.average_cost) * p.quantity
    }, 0)

    const investedValue = positions.reduce((sum, p) => sum + p.average_cost * p.quantity, 0)
    const totalEquity = cash + investedValue + unrealizedPnl
    const totalReturn = INITIAL_BALANCE > 0 ? ((totalEquity - INITIAL_BALANCE) / INITIAL_BALANCE) * 100 : 0

    const pnls = trades.map((t) => t.pnl)
    const avgPnl = totalPnl / trades.length
    const stdDev = Math.sqrt(pnls.reduce((sum, p) => sum + Math.pow(p - avgPnl, 2), 0) / trades.length)
    const sharpeRatio = stdDev > 0 ? (avgPnl / stdDev) * Math.sqrt(252) : 0

    let peak = 0, maxDD = 0, cumPnl = 0
    for (const t of trades) {
      cumPnl += t.pnl
      if (cumPnl > peak) peak = cumPnl
      const dd = peak - cumPnl
      if (dd > maxDD) maxDD = dd
    }

    let consecutiveWins = 0, consecutiveLosses = 0, maxCW = 0, maxCL = 0
    for (const t of trades) {
      if (t.pnl > 0) { consecutiveWins++; consecutiveLosses = 0; if (consecutiveWins > maxCW) maxCW = consecutiveWins }
      else { consecutiveLosses++; consecutiveWins = 0; if (consecutiveLosses > maxCL) maxCL = consecutiveLosses }
    }

    return {
      totalTrades: trades.length, winRate: trades.length > 0 ? (wins.length / trades.length) * 100 : 0,
      totalPnl, avgWin, avgLoss, bestTrade, worstTrade, sharpeRatio, maxDrawdown: maxDD,
      unrealizedPnl, totalReturn, profitFactor,
      consecutiveWins, consecutiveLosses, maxConsecutiveWins: maxCW, maxConsecutiveLosses: maxCL,
    }
  }, [filteredTrades, positions, livePrices, cash])

  const equityData = useMemo(() => {
    if (filteredTrades.length === 0) return []
    const sorted = [...filteredTrades].sort((a, b) => new Date(a.closed_at).getTime() - new Date(b.closed_at).getTime())
    let equity = INITIAL_BALANCE
    return sorted.map((t) => {
      equity += t.pnl
      return {
        date: new Date(t.closed_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
        equity: Math.round(equity * 100) / 100,
        pnl: Math.round(t.pnl * 100) / 100,
      }
    })
  }, [filteredTrades])

  const pnlByStrategy = useMemo(() => {
    const map: Record<string, { name: string; pnl: number; count: number; color: string }> = {}
    for (const t of filteredTrades) {
      const strat = strategies.find((s) => s.id === t.strategy_id)
      const key = strat?.name || "No Strategy"
      const color = strat?.color || "#6b7280"
      if (!map[key]) map[key] = { name: key, pnl: 0, count: 0, color }
      map[key].pnl += t.pnl
      map[key].count++
    }
    return Object.values(map)
  }, [filteredTrades, strategies])

  const winLossData = useMemo(() => {
    const wins = filteredTrades.filter((t) => t.pnl > 0).length
    const losses = filteredTrades.filter((t) => t.pnl <= 0).length
    return [
      { name: "Wins", value: wins, fill: "#10b981" },
      { name: "Losses", value: losses, fill: "#ef4444" },
    ]
  }, [filteredTrades])

  const portfolioSummary = useMemo(() => [
    `Positions: ${positions.length}`,
    `Cash: $${cash.toFixed(2)}`,
    `Closed Trades: ${filteredTrades.length}`,
    `Realized P&L: $${stats.totalPnl.toFixed(2)}`,
    positions.map((p) => `${p.symbol}: ${p.quantity}x @ $${p.average_cost.toFixed(2)}`).join(", "),
  ].join("\n"), [positions, filteredTrades, stats.totalPnl, cash])

  const handleExportCSV = () => {
    const header = "Date,Symbol,Strategy,Entry,Exit,Qty,P&L,P&L %\n"
    const rows = filteredTrades
      .sort((a, b) => new Date(b.closed_at).getTime() - new Date(a.closed_at).getTime())
      .map((t) => {
        const strat = strategies.find((s) => s.id === t.strategy_id)?.name || ""
        return `${new Date(t.closed_at).toLocaleDateString()},${t.symbol},${strat},${t.entry_price.toFixed(2)},${t.exit_price.toFixed(2)},${t.quantity},${t.pnl.toFixed(2)},${t.pnl_percent.toFixed(1)}%`
      })
      .join("\n")
    const blob = new Blob([header + rows], { type: "text/csv" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `trade-history-${dateRange.toLowerCase()}-${new Date().toISOString().split("T")[0]}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const aiTabs = [
    { id: "health", label: "Health Score", icon: TrendingUp },
    { id: "chat", label: "AI Chat", icon: MessageSquare },
    { id: "trades", label: "Trade Review", icon: ClipboardList },
    { id: "market", label: "Market Outlook", icon: Globe },
  ] as const

  const trades = filteredTrades
  const investedValue = positions.reduce((sum, p) => sum + p.average_cost * p.quantity, 0)
  const unrealizedPnl = positions.reduce((sum, p) => {
    const price = livePrices[p.symbol] ?? p.average_cost
    return sum + (price - p.average_cost) * p.quantity
  }, 0)
  const totalEquity = cash + investedValue + unrealizedPnl
  const totalReturn = INITIAL_BALANCE > 0 ? ((totalEquity - INITIAL_BALANCE) / INITIAL_BALANCE) * 100 : 0

  if (loading) {
    return <AnalyticsSkeleton />
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl md:text-2xl font-bold flex items-center gap-2">
            <BarChart3 className="h-6 w-6" />Portfolio Analytics
          </h1>
          <p className="text-muted-foreground text-sm">Performance metrics and trade analysis</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex bg-muted rounded-lg p-0.5">
            {dateRanges.map((r) => (
              <Button
                key={r.value}
                variant={dateRange === r.value ? "default" : "ghost"}
                size="sm"
                className="h-7 px-2.5 text-xs cursor-pointer"
                onClick={() => setDateRange(r.value)}
              >
                {r.label}
              </Button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={handleExportCSV} disabled={filteredTrades.length === 0} className="cursor-pointer">
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Export CSV
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="bg-gradient-to-br from-blue-500/5 to-transparent border-blue-500/20">
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-sm text-blue-600"><DollarSign className="h-4 w-4" />Total Return</div>
            <div className={`text-xl md:text-2xl font-bold ${totalReturn >= 0 ? "text-green-600" : "text-red-600"}`}>
              {totalReturn >= 0 ? "+" : ""}{totalReturn.toFixed(1)}%
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Unrealized P&L</div>
            <div className={`text-xl font-bold ${unrealizedPnl >= 0 ? "text-green-600" : "text-red-600"}`}>
              {unrealizedPnl >= 0 ? "+" : ""}${unrealizedPnl.toFixed(2)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Invested</div>
            <div className="text-xl font-bold">${investedValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <div className="text-xs text-muted-foreground">{positions.length} position{positions.length !== 1 ? "s" : ""}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Cash</div>
            <div className="text-xl font-bold">${cash.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          </CardContent>
        </Card>
      </div>

      {filteredTrades.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12 text-muted-foreground">
            <BarChart3 className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p className="text-lg font-medium">No closed trades yet</p>
            <p className="text-sm mt-1">Trade metrics will appear here once you close positions.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="bg-gradient-to-br from-emerald-500/5 to-transparent border-emerald-500/20">
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-sm text-emerald-600"><Target className="h-4 w-4" />Win Rate</div>
                <div className="text-xl md:text-2xl font-bold">{stats.winRate.toFixed(0)}%</div>
                <div className="text-xs text-muted-foreground">{stats.totalTrades} trades</div>
              </CardContent>
            </Card>
            <Card className="bg-gradient-to-br from-red-500/5 to-transparent border-red-500/20">
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-sm text-red-500"><TrendingDown className="h-4 w-4" />Max Drawdown</div>
                <div className="text-xl md:text-2xl font-bold text-red-500">${stats.maxDrawdown.toFixed(2)}</div>
              </CardContent>
            </Card>
            <Card className="bg-gradient-to-br from-purple-500/5 to-transparent border-purple-500/20">
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-sm text-purple-600"><Activity className="h-4 w-4" />Sharpe Ratio</div>
                <div className="text-xl md:text-2xl font-bold">{stats.sharpeRatio.toFixed(2)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <div className="text-sm text-muted-foreground">Total P&L (Realized)</div>
                <div className={`text-xl font-bold ${stats.totalPnl >= 0 ? "text-green-600" : "text-red-600"}`}>
                  {stats.totalPnl >= 0 ? "+" : ""}${stats.totalPnl.toFixed(2)}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="pt-6">
                <div className="text-sm text-muted-foreground">Avg Win</div>
                <div className="text-xl font-bold text-green-600">${stats.avgWin.toFixed(2)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <div className="text-sm text-muted-foreground">Avg Loss</div>
                <div className="text-xl font-bold text-red-500">${stats.avgLoss.toFixed(2)}</div>
              </CardContent>
            </Card>
            <Card className="border-amber-500/20">
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-sm text-amber-600"><Trophy className="h-4 w-4" />Profit Factor</div>
                <div className="text-xl md:text-2xl font-bold">
                  {stats.profitFactor === Infinity ? "∞" : stats.profitFactor.toFixed(2)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-sm text-muted-foreground"><TrendingUp className="h-4 w-4 text-green-600" />Best Trade</div>
                {stats.bestTrade ? (
                  <>
                    <div className="text-lg font-bold text-green-600">+${stats.bestTrade.pnl.toFixed(2)}</div>
                    <div className="text-xs text-muted-foreground">{stats.bestTrade.symbol}</div>
                  </>
                ) : <div className="text-lg font-bold text-muted-foreground">--</div>}
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-sm text-muted-foreground"><AlertTriangle className="h-4 w-4 text-red-500" />Worst Trade</div>
                {stats.worstTrade ? (
                  <>
                    <div className="text-lg font-bold text-red-500">${stats.worstTrade.pnl.toFixed(2)}</div>
                    <div className="text-xs text-muted-foreground">{stats.worstTrade.symbol}</div>
                  </>
                ) : <div className="text-lg font-bold text-muted-foreground">--</div>}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-sm text-muted-foreground"><Flame className="h-4 w-4 text-orange-500" />Streak</div>
                <div className="flex gap-3">
                  <div>
                    <div className="text-lg font-bold text-green-600">{stats.maxConsecutiveWins}W</div>
                    <div className="text-xs text-muted-foreground">Best</div>
                  </div>
                  <div>
                    <div className="text-lg font-bold text-red-500">{stats.maxConsecutiveLosses}L</div>
                    <div className="text-xs text-muted-foreground">Worst</div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {equityData.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Equity Curve</CardTitle>
            <CardDescription>Portfolio equity over time based on closed trades</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={equityData}>
                  <defs>
                    <linearGradient id="equityGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#3b82f6" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
                  <Tooltip
                    contentStyle={{ borderRadius: "8px", border: "1px solid hsl(var(--border))", background: "hsl(var(--card))" }}
                    formatter={(value: any) => [`$${Number(value).toLocaleString()}`, "Equity"]}
                  />
                  <ReferenceLine y={INITIAL_BALANCE} stroke="#6b7280" strokeDasharray="5 5" strokeOpacity={0.5} label={{ value: "Start", position: "left", fontSize: 11, fill: "#6b7280" }} />
                  <Area type="monotone" dataKey="equity" stroke="#3b82f6" fill="url(#equityGradient)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {winLossData.some((d) => d.value > 0) && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><PieIcon className="h-4 w-4" />Win / Loss Distribution</CardTitle>
              <CardDescription>{stats.totalTrades} trades — {stats.winRate.toFixed(0)}% win rate</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-[200px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={winLossData} cx="50%" cy="50%" innerRadius={55} outerRadius={80} dataKey="value" strokeWidth={2}>
                      {winLossData.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} stroke="hsl(var(--card))" />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: any, name: any) => [`${value} trades`, String(name)]} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex justify-center gap-6 mt-2">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full bg-emerald-500" />
                  <span className="text-sm">Wins ({winLossData[0].value})</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full bg-red-500" />
                  <span className="text-sm">Losses ({winLossData[1].value})</span>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {pnlByStrategy.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>P&L by Strategy</CardTitle>
              <CardDescription>{pnlByStrategy.length} strategies</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-[200px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={pnlByStrategy}>
                    <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `$${v}`} />
                    <Tooltip
                      contentStyle={{ borderRadius: "8px", border: "1px solid hsl(var(--border))", background: "hsl(var(--card))" }}
                      formatter={(value: any, _name: any, props: any) => [`$${Number(value).toFixed(2)} (${props.payload.count} trades)`, "P&L"]}
                    />
                    <Bar dataKey="pnl" radius={[6, 6, 0, 0]}>
                      {pnlByStrategy.map((entry, i) => (
                        <Cell key={i} fill={entry.pnl >= 0 ? "#10b981" : "#ef4444"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Brain className="h-5 w-5 text-primary" />
            AI Insights
          </h2>
          <div className="flex gap-1">
            {aiTabs.map((tab) => (
              <Button
                key={tab.id}
                variant={aiTab === tab.id ? "default" : "ghost"}
                size="sm"
                onClick={() => setAiTab(tab.id)}
                className="gap-1.5 cursor-pointer"
              >
                <tab.icon className="h-3.5 w-3.5" />
                {tab.label}
              </Button>
            ))}
          </div>
        </div>

        {aiTab === null && (
          <Card>
            <CardContent className="flex flex-col items-center gap-4 py-8">
              <Brain className="h-10 w-10 text-primary" />
              <p className="text-muted-foreground">Select a tab above to get AI-powered insights</p>
            </CardContent>
          </Card>
        )}
        {aiTab === "health" && positions.length > 0 && (
          <HealthScoreCard positions={positions} closedTrades={closedTrades} cash={cash} />
        )}
        {aiTab === "chat" && (
          <AIChat portfolioSummary={portfolioSummary} />
        )}
        {aiTab === "trades" && closedTrades.length > 0 && (
          <TradeReview closedTrades={closedTrades} />
        )}
        {aiTab === "market" && positions.length > 0 && (
          <MarketOutlook positions={positions} />
        )}
      </div>

      {trades.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Trade History</CardTitle>
            <CardDescription>{trades.length} trade{trades.length !== 1 ? "s" : ""} in selected period</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Symbol</TableHead>
                  <TableHead>Entry</TableHead>
                  <TableHead>Exit</TableHead>
                  <TableHead>Shares</TableHead>
                  <TableHead>P&L</TableHead>
                  <TableHead>P&L %</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {trades.map((t, i) => (
                  <TableRow key={t.id} className={i % 2 === 1 ? "bg-muted/20" : ""}>
                    <TableCell className="font-semibold">{t.symbol}</TableCell>
                    <TableCell className="font-mono text-xs">${t.entry_price.toFixed(2)}</TableCell>
                    <TableCell className="font-mono text-xs">${t.exit_price.toFixed(2)}</TableCell>
                    <TableCell>{t.quantity}</TableCell>
                    <TableCell>
                      {t.pnl === 0 ? (
                        <Badge variant="outline" className="text-xs text-muted-foreground">Scratch</Badge>
                      ) : (
                        <span className={`font-semibold ${t.pnl >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {t.pnl >= 0 ? "+" : ""}${t.pnl.toFixed(2)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={t.pnl_percent > 0 ? "default" : t.pnl_percent < 0 ? "destructive" : "outline"} className="text-xs font-medium">
                        {t.pnl_percent > 0 ? "+" : ""}{t.pnl_percent.toFixed(1)}%
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {new Date(t.closed_at).toLocaleDateString("en-US", { year: "numeric", month: "numeric", day: "numeric" })}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {trades.length === 0 && filteredTrades.length === 0 && allTrades.length === 0 && (
        <Card>
          <CardContent className="text-center py-12 text-muted-foreground">
            <BarChart3 className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No closed trades yet.</p>
            <p className="text-sm mt-1">Close some positions to see trade analytics here.</p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
