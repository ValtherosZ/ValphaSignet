import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { TrendingUp, TrendingDown, AlertTriangle, Target, RefreshCw } from "lucide-react"

interface HealthScore {
  score: number
  diversification: { score: number; issues: string[] }
  risk: { score: number; issues: string[] }
  performance: { score: number; issues: string[] }
  summary: string
  topRecommendation: string
}

interface Props {
  positions: any[]
  closedTrades: any[]
  cash: number
}

function ScoreGauge({ score, label }: { score: number; label: string }) {
  const color =
    score >= 80 ? "text-green-500" : score >= 60 ? "text-yellow-500" : score >= 40 ? "text-orange-500" : "text-red-500"
  const bgColor =
    score >= 80 ? "bg-green-500" : score >= 60 ? "bg-yellow-500" : score >= 40 ? "bg-orange-500" : "bg-red-500"

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative h-28 w-28">
        <svg className="h-28 w-28 -rotate-90" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="42" fill="none" stroke="hsl(var(--muted))" strokeWidth="8" />
          <circle
            cx="50"
            cy="50"
            r="42"
            fill="none"
            className={color.replace("text-", "stroke-")}
            strokeWidth="8"
            strokeDasharray={`${(score / 100) * 264} 264`}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={`text-xl md:text-2xl font-bold ${color}`}>{score}</span>
        </div>
      </div>
      <span className="text-sm font-medium text-muted-foreground">{label}</span>
    </div>
  )
}

function CategoryCard({ title, score, issues, icon: Icon }: { title: string; score: number; issues: string[]; icon: any }) {
  const color = score >= 70 ? "text-green-600" : score >= 50 ? "text-yellow-600" : "text-red-600"
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Icon className="h-4 w-4" />
            {title}
          </CardTitle>
          <Badge variant={score >= 70 ? "default" : score >= 50 ? "secondary" : "destructive"}>
            {score}/100
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        {issues.length > 0 ? (
          <ul className="space-y-1">
            {issues.map((issue, i) => (
              <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 rounded-full bg-muted-foreground shrink-0" />
                {issue}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-green-600">No issues found</p>
        )}
      </CardContent>
    </Card>
  )
}

export function HealthScoreCard({ positions, closedTrades, cash }: Props) {
  const [score, setScore] = useState<HealthScore | null>(null)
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
          type: "health_score",
          positions: positions.map((p) => ({
            symbol: p.symbol,
            quantity: p.quantity,
            average_cost: p.average_cost,
            strategy: p.strategy_id,
            stop_loss: p.stop_loss,
            sector: p.sector,
          })),
          closedTrades: closedTrades.map((t) => ({
            symbol: t.symbol,
            pnl: t.pnl,
            pnl_percent: t.pnl_percent,
            strategy: t.strategy_id,
          })),
        }),
      })
      const data = await res.json()
      if (data.error) {
        setError(data.error)
        return
      }
      const cleaned = data.analysis.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim()
      const parsed = JSON.parse(cleaned)
      setScore(parsed)
    } catch (err: any) {
      setError(err.message || "Failed to analyze portfolio")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (positions.length > 0 && !score && !loading) {
      analyze()
    }
  }, [positions.length])

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex justify-center"><Skeleton className="h-32 w-32 rounded-full" /></div>
        <div className="grid gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-40" />)}
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-8">
          <AlertTriangle className="h-8 w-8 text-yellow-500" />
          <p className="text-muted-foreground">{error}</p>
          <Button onClick={analyze} variant="outline">Retry</Button>
        </CardContent>
      </Card>
    )
  }

  if (!score) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-8">
          <p className="text-muted-foreground">Click analyze to get your portfolio health score</p>
          <Button onClick={analyze}>Analyze Portfolio</Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-6">
          <ScoreGauge score={score.score} label="Overall Score" />
          <div className="space-y-2 max-w-md">
            <p className="text-sm">{score.summary}</p>
            <div className="bg-primary/10 border border-primary/20 rounded-md p-3">
              <p className="text-sm font-medium flex items-center gap-2">
                <Target className="h-4 w-4 text-primary" />
                Top Recommendation
              </p>
              <p className="text-sm text-muted-foreground mt-1">{score.topRecommendation}</p>
            </div>
          </div>
        </div>
        <Button onClick={analyze} variant="outline" size="sm" disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <CategoryCard title="Diversification" score={score.diversification.score} issues={score.diversification.issues} icon={TrendingUp} />
        <CategoryCard title="Risk Management" score={score.risk.score} issues={score.risk.issues} icon={AlertTriangle} />
        <CategoryCard title="Performance" score={score.performance.score} issues={score.performance.issues} icon={Target} />
      </div>
    </div>
  )
}
