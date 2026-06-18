import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { HealthBadge, statusForScore } from "./health-badge"
import { SparklineChart } from "./sparkline-chart"
import { TrendingUp, TrendingDown, BarChart3, Activity } from "lucide-react"

interface AssetCardProps {
  symbol: string
  name?: string
  price: number
  entryPrice?: number
  quantity?: number
  healthScore: number | null
  peRatio: number | null
  rsi: number | null
  marketCap: number | null
  dividendYield: number | null
  sparklineData: number[]
  strategy?: { name: string; color: string } | null
}

export function AssetCard({
  symbol,
  name,
  price,
  entryPrice,
  quantity,
  healthScore,
  peRatio,
  rsi,
  marketCap,
  dividendYield,
  sparklineData,
  strategy,
}: AssetCardProps) {
  const pnl = entryPrice && quantity ? (price - entryPrice) * quantity : null
  const pnlPct = entryPrice ? ((price - entryPrice) / entryPrice) * 100 : null
  const status = statusForScore(healthScore)

  return (
    <Card className="overflow-hidden">
      <div className={`h-1 ${status === "healthy" ? "bg-green-500" : status === "warning" ? "bg-yellow-500" : "bg-muted-foreground"}`} />
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-lg">{symbol}</span>
              <HealthBadge score={healthScore} />
            </div>
            {name && <p className="text-xs text-muted-foreground">{name}</p>}
            {strategy && (
              <Badge variant="outline" className="mt-1 text-xs gap-1">
                <span className={`h-2 w-2 rounded-full ${strategy.color}`} />
                {strategy.name}
              </Badge>
            )}
          </div>
          <div className="text-right">
            <div className="font-bold">${price.toFixed(2)}</div>
            {pnl !== null && pnlPct !== null && (
              <div className={`text-xs flex items-center justify-end ${pnl >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
                {pnl >= 0 ? <TrendingUp className="h-3 w-3 mr-0.5" /> : <TrendingDown className="h-3 w-3 mr-0.5" />}
                ${Math.abs(pnl).toFixed(2)} ({pnlPct >= 0 ? "+" : ""}{pnlPct.toFixed(1)}%)
              </div>
            )}
          </div>
        </div>

        <SparklineChart data={sparklineData} />

        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
          {peRatio !== null && (
            <div className="flex items-center gap-1 text-muted-foreground">
              <BarChart3 className="h-3 w-3" />P/E: <span className="text-foreground font-medium">{peRatio.toFixed(1)}</span>
            </div>
          )}
          {rsi !== null && (
            <div className="flex items-center gap-1 text-muted-foreground">
              <Activity className="h-3 w-3" />RSI: <span className={`font-medium ${rsi < 30 ? "text-green-600" : rsi > 70 ? "text-muted-foreground" : ""}`}>{rsi.toFixed(0)}</span>
            </div>
          )}
          {marketCap !== null && (
            <div className="text-muted-foreground">
              MCap: <span className="text-foreground font-medium">${formatLargeNumber(marketCap)}</span>
            </div>
          )}
          {dividendYield !== null && dividendYield > 0 && (
            <div className="text-muted-foreground">
              Div: <span className="text-foreground font-medium">{(dividendYield * 100).toFixed(2)}%</span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function formatLargeNumber(n: number): string {
  if (n >= 1e12) return (n / 1e12).toFixed(1) + "T"
  if (n >= 1e9) return (n / 1e9).toFixed(1) + "B"
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M"
  return n.toLocaleString()
}
