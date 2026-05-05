import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { ClipboardList, Loader2, AlertTriangle } from "lucide-react"

interface Props {
  closedTrades: any[]
}

export function TradeReview({ closedTrades }: Props) {
  const [review, setReview] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const analyze = async () => {
    if (closedTrades.length === 0) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch("/api/ai-analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "trade_review",
          closedTrades: closedTrades.map((t) => ({
            symbol: t.symbol,
            entry_price: t.entry_price,
            exit_price: t.exit_price,
            quantity: t.quantity,
            pnl: t.pnl,
            pnl_percent: t.pnl_percent,
            strategy: t.strategy_id,
            closed_at: t.closed_at,
          })),
        }),
      })
      const data = await res.json()
      if (data.error) {
        setError(data.error)
        return
      }
      setReview(data.analysis)
    } catch (err: any) {
      setError(err.message || "Failed to review trades")
    } finally {
      setLoading(false)
    }
  }

  const wins = closedTrades.filter((t) => t.pnl > 0).length
  const losses = closedTrades.filter((t) => t.pnl <= 0).length
  const totalPnl = closedTrades.reduce((s, t) => s + t.pnl, 0)

  if (closedTrades.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-12">
          <ClipboardList className="h-12 w-12 text-muted-foreground" />
          <p className="text-muted-foreground">No closed trades yet. Start trading to get AI-powered trade reviews.</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex gap-4">
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Trades:</span>
            <Badge>{closedTrades.length}</Badge>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">W/L:</span>
            <Badge variant="default">{wins}</Badge>
            <span className="text-muted-foreground">/</span>
            <Badge variant="destructive">{losses}</Badge>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">P&L:</span>
            <span className={totalPnl >= 0 ? "text-green-600 font-medium" : "text-red-600 font-medium"}>
              ${totalPnl.toFixed(2)}
            </span>
          </div>
        </div>
        <Button onClick={analyze} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <ClipboardList className="h-4 w-4 mr-2" />}
          {review ? "Re-Analyze" : "Analyze My Trades"}
        </Button>
      </div>

      {loading && (
        <Card>
          <CardContent className="space-y-3 py-6">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-6 w-40 mt-4" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
          </CardContent>
        </Card>
      )}

      {error && (
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-8">
            <AlertTriangle className="h-8 w-8 text-yellow-500" />
            <p className="text-muted-foreground">{error}</p>
            <Button onClick={analyze} variant="outline">Retry</Button>
          </CardContent>
        </Card>
      )}

      {review && !loading && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <ClipboardList className="h-5 w-5" />
              AI Trade Review
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="prose prose-sm dark:prose-invert max-w-none whitespace-pre-wrap">{review}</div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
