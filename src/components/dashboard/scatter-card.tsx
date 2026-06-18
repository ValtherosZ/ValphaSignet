import { useQuery } from "@tanstack/react-query"
import { ScatterChart as ScatterIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ScatterChart, type ScatterPoint } from "@/components/charts/scatter-chart"
import { cn } from "@/lib/utils"

interface Mover {
  symbol: string
  changePercent: number
  marketCap: number | null
  pe: number | null
  sector: string | null
}

export function ScatterCard({ className }: { className?: string }) {
  const { data, isLoading } = useQuery<Mover[]>({
    queryKey: ["scatter-movers"],
    queryFn: async () => {
      const res = await fetch("/api/screener?mode=movers&limit=15")
      if (!res.ok) return []
      const j = await res.json()
      return [...(j.gainers || []), ...(j.losers || [])].slice(0, 20)
    },
    staleTime: 60_000,
    retry: 1,
  })

  const points: ScatterPoint[] = (data ?? [])
    .filter((m) => m.pe != null && m.marketCap != null)
    .map((m) => ({ x: m.pe!, y: m.changePercent, size: m.marketCap!, name: m.symbol, group: m.sector || "Other" }))

  return (
    <Card className={cn("relative overflow-hidden", className)}>
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-orange-500 via-yellow-400 to-emerald-500" />
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ScatterIcon className="h-4 w-4 text-orange-500" /> Valuation Scatter
        </CardTitle>
        <CardDescription>P/E vs daily change %, sized by market cap</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-[240px] rounded-lg" />
        ) : points.length < 2 ? (
          <div className="flex h-[240px] items-center justify-center text-sm text-muted-foreground">Not enough data</div>
        ) : (
          <ScatterChart data={points} height={240} />
        )}
      </CardContent>
    </Card>
  )
}
