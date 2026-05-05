import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Globe, Loader2, AlertTriangle } from "lucide-react"

interface Props {
  positions: any[]
}

export function MarketOutlook({ positions }: Props) {
  const [outlook, setOutlook] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const analyze = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch("/api/ai-analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "market_outlook",
          positions: positions.map((p) => ({
            symbol: p.symbol,
            quantity: p.quantity,
            average_cost: p.average_cost,
            sector: p.sector,
          })),
        }),
      })
      const data = await res.json()
      if (data.error) {
        setError(data.error)
        return
      }
      setOutlook(data.analysis)
    } catch (err: any) {
      setError(err.message || "Failed to get market outlook")
    } finally {
      setLoading(false)
    }
  }

  if (positions.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-12">
          <Globe className="h-12 w-12 text-muted-foreground" />
          <p className="text-muted-foreground">No open positions. Add positions to get relevant market insights.</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          AI analysis for your {positions.length} position{positions.length !== 1 ? "s" : ""}
        </p>
        <Button onClick={analyze} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Globe className="h-4 w-4 mr-2" />}
          {outlook ? "Refresh Outlook" : "Get Market Outlook"}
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

      {outlook && !loading && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Globe className="h-5 w-5" />
              Market Outlook
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="prose prose-sm dark:prose-invert max-w-none whitespace-pre-wrap">{outlook}</div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
