import { Card, CardContent } from "@/components/ui/card"
import { DollarSign, TrendingUp, Wallet, TrendingDown, PiggyBank } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { useWalletContext } from "@/hooks/use-wallet-data"

export function BalanceOverview() {
  const { positions, cash, closedTrades, livePrices, loading } = useWalletContext()

  const costBasis = positions.reduce((sum, p) => sum + p.average_cost * p.quantity, 0)

  const unrealizedPnL = positions.reduce((sum, p) => {
    const price = livePrices[p.symbol] ?? p.average_cost
    return sum + (price - p.average_cost) * p.quantity
  }, 0)

  const realizedPnL = closedTrades.reduce((sum, t) => sum + t.pnl, 0)
  const totalPnL = unrealizedPnL + realizedPnL

  const cards = [
    {
      title: "Total Balance",
      value: `$${cash.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      sub: `${totalPnL >= 0 ? "+" : ""}$${totalPnL.toFixed(2)} total P&L`,
      valueColor: totalPnL >= 0 ? "text-green-600" : "text-muted-foreground",
      gradient: "from-blue-500/5 to-transparent border-blue-500/20",
      iconColor: "text-blue-600",
      icon: DollarSign,
    },
    {
      title: "Invested",
      value: `$${costBasis.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      sub: `${positions.length} open position${positions.length !== 1 ? "s" : ""}`,
      valueColor: "text-foreground",
      gradient: "from-purple-500/5 to-transparent border-purple-500/20",
      iconColor: "text-purple-600",
      icon: PiggyBank,
    },
    {
      title: "Unrealized P&L",
      value: `${unrealizedPnL >= 0 ? "+" : ""}$${unrealizedPnL.toFixed(2)}`,
      sub: "Based on live prices",
      valueColor: unrealizedPnL >= 0 ? "text-green-600" : "text-muted-foreground",
      gradient: unrealizedPnL >= 0
        ? "from-green-500/5 to-transparent border-green-500/20"
        : "from-red-500/5 to-transparent border-border/20",
      iconColor: unrealizedPnL >= 0 ? "text-green-600" : "text-muted-foreground",
      icon: unrealizedPnL >= 0 ? TrendingUp : TrendingDown,
    },
    {
      title: "Available Cash",
      value: `$${cash.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      sub: "Ready to deploy",
      valueColor: "text-foreground",
      gradient: "from-emerald-500/5 to-transparent border-emerald-500/20",
      iconColor: "text-emerald-600",
      icon: Wallet,
    },
  ]

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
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
    )
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <Card key={card.title} className={`bg-gradient-to-br ${card.gradient}`}>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-sm">
              <card.icon className={`h-4 w-4 ${card.iconColor}`} />
              <span className="text-muted-foreground">{card.title}</span>
            </div>
            <div className={`text-xl md:text-2xl font-bold mt-1 ${card.valueColor}`}>{card.value}</div>
            <p className="text-xs text-muted-foreground mt-1">{card.sub}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
