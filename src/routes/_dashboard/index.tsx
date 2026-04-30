import { createFileRoute } from "@tanstack/react-router"
import { TrendingUp, DollarSign, Activity, Wallet, ArrowUpRight, ArrowDownRight } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { TradingViewWidget } from "@/components/trading-view-widget"
import { usePortfolioData } from "@/hooks/use-market-data"

export const Route = createFileRoute("/_dashboard/")({
  component: DashboardPage,
})

const recentTrades = [
  { symbol: "NVDA", type: "BUY", shares: 10, price: 875.28, time: "10:30 AM", status: "Completed" },
  { symbol: "AMD", type: "SELL", shares: 25, price: 142.67, time: "09:45 AM", status: "Completed" },
  { symbol: "INTC", type: "BUY", shares: 50, price: 43.21, time: "09:15 AM", status: "Pending" },
]

function DashboardPage() {
  const {
    holdings,
    totalValue,
    totalChange,
    totalChangePercent,
    loading: portfolioLoading,
  } = usePortfolioData()

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Portfolio</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {portfolioLoading ? (
              <Skeleton className="h-8 w-32" />
            ) : (
              <div className="text-2xl font-bold">${totalValue.toLocaleString()}</div>
            )}
            <p className="text-xs text-muted-foreground">
              <span className={`flex items-center ${totalChange >= 0 ? "text-green-600" : "text-red-600"}`}>
                {totalChange >= 0 ? <ArrowUpRight className="h-3 w-3 mr-1" /> : <ArrowDownRight className="h-3 w-3 mr-1" />}
                {totalChangePercent >= 0 ? "+" : ""}{totalChangePercent.toFixed(2)}% today
              </span>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Day's Gain/Loss</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {portfolioLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <div className={`text-2xl font-bold ${totalChange >= 0 ? "text-green-600" : "text-red-600"}`}>
                {totalChange >= 0 ? "+" : ""}${totalChange.toFixed(2)}
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              <span className={totalChange >= 0 ? "text-green-600" : "text-red-600"}>
                {totalChangePercent >= 0 ? "+" : ""}{totalChangePercent.toFixed(2)}%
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
            <div className="text-2xl font-bold">$12,450.00</div>
            <p className="text-xs text-muted-foreground">Available to trade</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Positions</CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{holdings.length}</div>
            <p className="text-xs text-muted-foreground">
              {holdings.filter((h) => h.change > 0).length} profitable positions
            </p>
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
                  <TableHead>Shares</TableHead>
                  <TableHead>Price</TableHead>
                  <TableHead>Change</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {portfolioLoading
                  ? Array.from({ length: 4 }).map((_, i) => (
                      <TableRow key={i}>
                        {Array.from({ length: 5 }).map((_, j) => (
                          <TableCell key={j}><Skeleton className={`h-4 w-${[20, 12, 16, 20, 24][j]}`} /></TableCell>
                        ))}
                      </TableRow>
                    ))
                  : holdings.map((stock) => (
                      <TableRow key={stock.symbol}>
                        <TableCell>
                          <div>
                            <div className="font-medium">{stock.symbol}</div>
                            <div className="text-sm text-muted-foreground">{stock.name}</div>
                          </div>
                        </TableCell>
                        <TableCell>{stock.shares}</TableCell>
                        <TableCell>${stock.price.toFixed(2)}</TableCell>
                        <TableCell>
                          <div className={`flex items-center ${stock.change >= 0 ? "text-green-600" : "text-red-600"}`}>
                            {stock.change >= 0 ? <ArrowUpRight className="h-3 w-3 mr-1" /> : <ArrowDownRight className="h-3 w-3 mr-1" />}
                            ${Math.abs(stock.change).toFixed(2)} ({stock.changePercent.toFixed(2)}%)
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-medium">${stock.value.toLocaleString()}</TableCell>
                      </TableRow>
                    ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Trades</CardTitle>
            <CardDescription>Your latest trading activity</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {recentTrades.map((trade, index) => (
                <div key={index} className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex items-center gap-3">
                    <Badge variant={trade.type === "BUY" ? "default" : "secondary"}>{trade.type}</Badge>
                    <div>
                      <div className="font-medium">{trade.symbol}</div>
                      <div className="text-sm text-muted-foreground">{trade.shares} shares @ ${trade.price}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-medium">{trade.time}</div>
                    <Badge variant={trade.status === "Completed" ? "default" : "outline"}>{trade.status}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
