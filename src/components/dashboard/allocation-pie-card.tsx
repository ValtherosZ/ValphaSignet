import { useMemo } from "react"
import { PieChart as PieIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { PieChart } from "@/components/charts/pie-chart"
import { useWalletData, useLivePricesFromContext } from "@/hooks/use-wallet-data"
import { cn } from "@/lib/utils"

export function AllocationPieCard({ className }: { className?: string }) {
  const { positions, loading } = useWalletData()
  const livePrices = useLivePricesFromContext()

  const data = useMemo(
    () =>
      positions
        .map((p) => {
          const price = livePrices[p.symbol] ?? p.average_cost
          return { name: p.symbol, value: price * p.quantity }
        })
        .filter((d) => d.value > 0)
        .sort((a, b) => b.value - a.value)
        .slice(0, 8),
    [positions, livePrices],
  )

  return (
    <Card className={cn("relative overflow-hidden", className)}>
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-orange-500 via-yellow-400 to-emerald-500" />
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <PieIcon className="h-4 w-4 text-orange-500" /> Allocation
        </CardTitle>
        <CardDescription>Portfolio breakdown by position</CardDescription>
      </CardHeader>
      <CardContent>
        {loading || data.length === 0 ? (
          <Skeleton className="h-[240px] rounded-lg" />
        ) : (
          <PieChart data={data} donut height={240} />
        )}
      </CardContent>
    </Card>
  )
}
