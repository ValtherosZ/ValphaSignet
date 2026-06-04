import { useState, useEffect, useCallback } from "react"
import { AssetCard } from "./asset-card"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { HealthBadge, statusForScore } from "./health-badge"
import { Skeleton } from "@/components/ui/skeleton"

interface AssetData {
  symbol: string
  name: string
  quantity: number
  average_cost: number
  strategy_id: string | null
}

interface Fundamentals {
  price: number | null
  pe_ratio: number | null
  rsi_14: number | null
  market_cap: number | null
  dividend_yield: number | null
  health_score: number | null
  health_status: string | null
}

interface StrategyMap {
  [id: string]: { name: string; color: string }
}

export function MonitoringWall() {
  const [assets, setAssets] = useState<AssetData[]>([])
  const [fundamentals, setFundamentals] = useState<Map<string, Fundamentals>>(new Map())
  const [sparklines, setSparklines] = useState<Map<string, number[]>>(new Map())
  const [strategies, setStrategies] = useState<StrategyMap>({})
  const [loading, setLoading] = useState(true)
  const [healthBreakdown, setHealthBreakdown] = useState<{ total: number; volatility: number | { score: number }; valuation: number | { score: number }; momentum: number | { score: number } } | null>(null)

  const loadData = useCallback(async () => {
    try {
      const [assetsRes, healthRes] = await Promise.all([
        fetch("/api/assets"),
        fetch("/api/health-score").catch(() => null),
      ])

      const assetsData = await assetsRes.json()
      setAssets(assetsData.positions || [])

      const stratMap: StrategyMap = {}
      for (const s of assetsData.strategies || []) {
        stratMap[s.id] = { name: s.name, color: s.color }
      }
      setStrategies(stratMap)

      if (healthRes?.ok) {
        const health = await healthRes.json()
        setHealthBreakdown({
          total: health.total,
          volatility: typeof health.volatility === "object" ? health.volatility.score : health.volatility,
          valuation: typeof health.valuation === "object" ? health.valuation.score : health.valuation,
          momentum: typeof health.momentum === "object" ? health.momentum.score : health.momentum,
        })
      }

      const symbols = (assetsData.positions || []).map((a: AssetData) => a.symbol)
      if (symbols.length > 0) {
        const [fundRes, sparkRes] = await Promise.all([
          fetch(`/api/fundamentals?symbols=${symbols.join(",")}`),
          fetch(`/api/price-history?symbols=${symbols.join(",")}&hours=72`).catch(() => null),
        ])

        const fundData = await fundRes.json()
        const fundMap = new Map<string, Fundamentals>()
        for (const [sym, data] of Object.entries(fundData || {})) {
          fundMap.set(sym, data as Fundamentals)
        }
        setFundamentals(fundMap)

        if (sparkRes?.ok) {
          const sparkData = await sparkRes.json()
          const sparkMap = new Map<string, number[]>()
          for (const [sym, prices] of Object.entries(sparkData || {})) {
            sparkMap.set(sym, (prices as any[]).map((p: any) => Number(p.price)))
          }
          setSparklines(sparkMap)
        }
      }
    } catch (err) {
      console.error("Failed to load monitoring data:", err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
    const interval = setInterval(loadData, 30000)
    return () => clearInterval(interval)
  }, [loadData])

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i}><CardContent className="p-4"><Skeleton className="h-32 w-full" /></CardContent></Card>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {healthBreakdown && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Portfolio Health</CardTitle>
                <CardDescription>Composite score based on volatility, valuation, and momentum</CardDescription>
              </div>
              <div className="text-2xl md:text-3xl font-bold">{healthBreakdown.total}</div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-4">
              <HealthBar label="Volatility" score={healthBreakdown.volatility} weight="30%" />
              <HealthBar label="Valuation" score={healthBreakdown.valuation} weight="35%" />
              <HealthBar label="Momentum" score={healthBreakdown.momentum} weight="35%" />
            </div>
          </CardContent>
        </Card>
      )}

      {assets.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <p>No active positions to monitor.</p>
          <p className="text-sm mt-1">Add positions on the Wallet page to start monitoring.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {assets.map((asset) => {
            const fund = fundamentals.get(asset.symbol)
            const strategy = asset.strategy_id ? strategies[asset.strategy_id] : null
            return (
              <AssetCard
                key={asset.symbol}
                symbol={asset.symbol}
                name={asset.name}
                price={fund?.price ?? asset.average_cost}
                entryPrice={asset.average_cost}
                quantity={asset.quantity}
                healthScore={fund?.health_score ?? null}
                peRatio={fund?.pe_ratio ?? null}
                rsi={fund?.rsi_14 ?? null}
                marketCap={fund?.market_cap ?? null}
                dividendYield={fund?.dividend_yield ?? null}
                sparklineData={sparklines.get(asset.symbol) || [fund?.price ?? asset.average_cost]}
                strategy={strategy}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

function HealthBar({ label, score, weight }: { label: string; score: number; weight: string }) {
  const status = statusForScore(score)
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">{score}/100</span>
      </div>
      <div className="h-2 bg-muted rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${status === "healthy" ? "bg-green-500" : status === "warning" ? "bg-yellow-500" : "bg-red-500"}`}
          style={{ width: `${score}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">{weight} weight</p>
    </div>
  )
}
