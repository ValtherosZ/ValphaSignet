import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { DollarSign, TrendingUp, Wallet, PiggyBank } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { useWalletContext } from "@/hooks/use-wallet-data"

export function BalanceOverview() {
  const { positions, cash, closedTrades, livePrices, loading } = useWalletContext()

  const invested = positions.reduce((sum, p) => {
    const price = livePrices[p.symbol] ?? p.average_cost
    return sum + price * p.quantity
  }, 0)

  const totalBalance = cash + invested

  const unrealizedPnL = positions.reduce((sum, p) => {
    const price = livePrices[p.symbol] ?? p.average_cost
    return sum + (price - p.average_cost) * p.quantity
  }, 0)

  const realizedPnL = closedTrades.reduce((sum, t) => sum + t.pnl, 0)
  const totalPnL = unrealizedPnL + realizedPnL

  const cards = [
    {
      title: "Total Balance",
      value: `$${totalBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      sub: `${totalPnL >= 0 ? "+" : ""}$${totalPnL.toFixed(2)} total P&L`,
      color: totalPnL >= 0 ? "text-green-600" : "text-red-600",
      icon: DollarSign,
    },
    {
      title: "Available Cash",
      value: `$${cash.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      sub: "Ready to deploy",
      color: "text-muted-foreground",
      icon: Wallet,
    },
    {
      title: "Invested",
      value: `$${invested.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      sub: `${positions.length} open position${positions.length !== 1 ? "s" : ""}`,
      color: "text-muted-foreground",
      icon: PiggyBank,
    },
    {
      title: "Unrealized P&L",
      value: `${unrealizedPnL >= 0 ? "+" : ""}$${unrealizedPnL.toFixed(2)}`,
      sub: "Based on live prices",
      color: unrealizedPnL >= 0 ? "text-green-600" : "text-red-600",
      icon: TrendingUp,
    },
  ]

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Card key={card.title}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <Skeleton className="h-4 w-24" />
              <card.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-8 w-32 mb-1" />
              <Skeleton className="h-3 w-20" />
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <Card key={card.title}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{card.title}</CardTitle>
            <card.icon className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${card.color}`}>{card.value}</div>
            <p className="text-xs text-muted-foreground">{card.sub}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
