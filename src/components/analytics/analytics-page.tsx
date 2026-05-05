import { useState, useEffect, useCallback, useMemo } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { TrendingUp, TrendingDown, Target, Award, Clock, BarChart3, Activity, DollarSign, Brain, MessageSquare, ClipboardList, Globe } from "lucide-react"
import { useWalletData } from "@/hooks/use-wallet-data"
import { useLivePrices } from "@/hooks/use-live-price"
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar } from "recharts"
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

export const INITIAL_BALANCE = 50000

export function AnalyticsPage() {
  const { positions, strategies, closedTrades, cash } = useWalletData()
  const symbols = positions.map((p) => p.symbol)
  const livePrices = useLivePrices(symbols)
  const [loading, setLoading] = useState(true)

  useEffect(() => { setLoading(false) }, [closedTrades])

  const stats = useMemo(() => {
    const trades = closedTrades as ClosedTrade[]
    if (trades.length === 0) {
      return {
        totalTrades: 0,
        winRate: 0,
        totalPnl: 0,
        avgWin: 0,
        avgLoss: 0,
        bestTrade: null as ClosedTrade | null,
        worstTrade: null as ClosedTrade | null,
        avgHoldDays: 0,
        sharpeRatio: 0,
        maxDrawdown: 0,
        unrealizedPnl: 0,
        totalReturn: 0,
      }
    }

    const wins = trades.filter((t) => t.pnl > 0)
    const losses = trades.filter((t) => t.pnl <= 0)
    const totalPnl = trades.reduce((sum, t) => sum + t.pnl, 0)
    const avgWin = wins.length > 0 ? wins.reduce((s, t) => s + t.pnl, 0) / wins.length : 0
    const avgLoss = losses.length > 0 ? Math.abs(losses.reduce((s, t) => s + t.pnl, 0) / losses.length) : 0

    const bestTrade = trades.reduce((best, t) => t.pnl > (best?.pnl ?? -Infinity) ? t : best, trades[0])
    const worstTrade = trades.reduce((worst, t) => t.pnl < (worst?.pnl ?? Infinity) ? t : worst, trades[0])

    const unrealizedPnl = positions.reduce((sum, p) => {
      const price = livePrices[p.symbol] ?? p.average_cost
      return sum + (price - p.average_cost) * p.quantity
    }, 0)

    const investedValue = positions.reduce((sum, p) => sum + p.average_cost * p.quantity, 0)
    const totalEquity = cash + investedValue + unrealizedPnl
    const totalReturn = ((totalEquity - INITIAL_BALANCE) / INITIAL_BALANCE) * 100

    const pnls = trades.map((t) => t.pnl)
    const avgPnl = totalPnl / trades.length
    const stdDev = Math.sqrt(pnls.reduce((sum, p) => sum + Math.pow(p - avgPnl, 2), 0) / trades.length)
    const sharpeRatio = stdDev > 0 ? (avgPnl / stdDev) * Math.sqrt(252) : 0

    let peak = 0
    let maxDD = 0
    let cumPnl = 0
    for (const t of trades) {
      cumPnl += t.pnl
      if (cumPnl > peak) peak = cumPnl
      const dd = peak - cumPnl
      if (dd > maxDD) maxDD = dd
    }

    return {
      totalTrades: trades.length,
      winRate: trades.length > 0 ? (wins.length / trades.length) * 100 : 0,
      totalPnl,
      avgWin,
      avgLoss,
      bestTrade,
      worstTrade,
      avgHoldDays: 0,
      sharpeRatio,
      maxDrawdown: maxDD,
      unrealizedPnl,
      totalReturn,
    }
  }, [closedTrades, positions, livePrices, cash])

  const equityData = useMemo(() => {
    const trades = closedTrades as ClosedTrade[]
    if (trades.length === 0) return []

    const sorted = [...trades].sort((a, b) => new Date(a.closed_at).getTime() - new Date(b.closed_at).getTime())
    let equity = INITIAL_BALANCE
    return sorted.map((t) => {
      equity += t.pnl
      return {
        date: new Date(t.closed_at).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        equity: Math.round(equity * 100) / 100,
        pnl: Math.round(t.pnl * 100) / 100,
      }
    })
  }, [closedTrades])

  const pnlByStrategy = useMemo(() => {
    const trades = closedTrades as ClosedTrade[]
    const map: Record<string, { name: string; pnl: number; count: number }> = {}
    for (const t of trades) {
      const strat = strategies.find((s) => s.id === t.strategy_id)
      const key = strat?.name || "No Strategy"
      if (!map[key]) map[key] = { name: key, pnl: 0, count: 0 }
      map[key].pnl += t.pnl
      map[key].count++
    }
    return Object.values(map)
  }, [closedTrades, strategies])

  const [aiTab, setAiTab] = useState<string | null>(null)

  const portfolioSummary = useMemo(() => [
    `Positions: ${positions.length}`,
    `Cash: $${cash.toFixed(2)}`,
    `Closed Trades: ${closedTrades.length}`,
    `Realized P&L: $${closedTrades.reduce((s, t) => s + t.pnl, 0).toFixed(2)}`,
    positions.map((p) => `${p.symbol}: ${p.quantity}x @ $${p.average_cost.toFixed(2)}`).join(", "),
  ].join("\n"), [positions, closedTrades, cash])

  if (loading) {
    return <div className="text-center py-12 text-muted-foreground">Loading analytics...</div>
  }

  const trades = closedTrades as ClosedTrade[]

  const aiTabs = [
    { id: "health", label: "Health Score", icon: TrendingUp },
    { id: "chat", label: "AI Chat", icon: MessageSquare },
    { id: "trades", label: "Trade Review", icon: ClipboardList },
    { id: "market", label: "Market Outlook", icon: Globe },
  ] as const

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <BarChart3 className="h-6 w-6" />Portfolio Analytics
        </h1>
        <p className="text-muted-foreground text-sm">Performance metrics and trade analysis</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-sm text-muted-foreground"><DollarSign className="h-4 w-4" />Total Return</div>
            <div className={`text-2xl font-bold ${stats.totalReturn >= 0 ? "text-green-600" : "text-red-600"}`}>
              {stats.totalReturn >= 0 ? "+" : ""}{stats.totalReturn.toFixed(1)}%
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-sm text-muted-foreground"><Target className="h-4 w-4" />Win Rate</div>
            <div className="text-2xl font-bold">{stats.winRate.toFixed(0)}%</div>
            <div className="text-xs text-muted-foreground">{stats.totalTrades} trades</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-sm text-muted-foreground"><TrendingDown className="h-4 w-4" />Max Drawdown</div>
            <div className="text-2xl font-bold text-red-500">${stats.maxDrawdown.toFixed(2)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-sm text-muted-foreground"><Activity className="h-4 w-4" />Sharpe Ratio</div>
            <div className="text-2xl font-bold">{stats.sharpeRatio.toFixed(2)}</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Total P&L (Realized)</div>
            <div className={`text-xl font-bold ${stats.totalPnl >= 0 ? "text-green-600" : "text-red-600"}`}>
              ${stats.totalPnl.toFixed(2)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Unrealized P&L</div>
            <div className={`text-xl font-bold ${stats.unrealizedPnl >= 0 ? "text-green-600" : "text-red-600"}`}>
              ${stats.unrealizedPnl.toFixed(2)}
            </div>
          </CardContent>
        </Card>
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
      </div>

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
                  <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                  <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(value: number) => [`$${value.toLocaleString()}`, "Equity"]} />
                  <Area type="monotone" dataKey="equity" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.1} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {pnlByStrategy.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>P&L by Strategy</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[200px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pnlByStrategy}>
                  <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `$${v}`} />
                  <Tooltip formatter={(value: number) => [`$${value.toFixed(2)}`, "P&L"]} />
                  <Bar dataKey="pnl" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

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
                className="gap-1.5"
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
            <CardDescription>All closed trades sorted by date</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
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
                {trades.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="font-medium">{t.symbol}</TableCell>
                    <TableCell>${t.entry_price.toFixed(2)}</TableCell>
                    <TableCell>${t.exit_price.toFixed(2)}</TableCell>
                    <TableCell>{t.quantity}</TableCell>
                    <TableCell className={t.pnl >= 0 ? "text-green-600" : "text-red-600"}>
                      {t.pnl >= 0 ? "+" : ""}${t.pnl.toFixed(2)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={t.pnl_percent >= 0 ? "default" : "destructive"}>
                        {t.pnl_percent >= 0 ? "+" : ""}{t.pnl_percent.toFixed(1)}%
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {new Date(t.closed_at).toLocaleDateString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {trades.length === 0 && (
        <Card>
          <CardContent className="text-center py-12 text-muted-foreground">
            <BarChart3 className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No closed trades yet.</p>
            <p className="text-sm mt-1">Close some positions to see analytics.</p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
