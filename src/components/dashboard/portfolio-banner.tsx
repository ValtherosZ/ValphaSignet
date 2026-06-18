import { ArrowUpRight, ArrowDownRight } from "lucide-react"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"

interface PortfolioBannerProps {
  totalValue: number
  unrealizedPnl: number
  changePercent: number
  positionsCount: number
  className?: string
}

export function PortfolioBanner({
  totalValue,
  unrealizedPnl,
  changePercent,
  positionsCount,
  className,
}: PortfolioBannerProps) {
  const up = unrealizedPnl >= 0

  return (
    <Card className={cn("relative overflow-hidden border-none shadow-sm", className)}>
      {/* Warm O/G/Y wash on white (no orbs / glass) */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-orange-50 via-yellow-50 to-emerald-50" />
      {/* Top accent rule */}
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-orange-500 via-yellow-400 to-emerald-500" />

      <div className="relative flex flex-col gap-4 p-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Total Portfolio Value
          </p>
          <div className="num mt-1 text-4xl font-bold tracking-tight text-gray-900 md:text-5xl">
            ${totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Across {positionsCount} position{positionsCount !== 1 ? "s" : ""}
          </p>
        </div>

        <div className="text-left md:text-right">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Unrealized P&amp;L
          </p>
          <div className={`num mt-1 flex items-center gap-1 text-2xl font-bold md:justify-end ${up ? "text-emerald-600" : "text-muted-foreground"}`}>
            {up ? <ArrowUpRight className="h-5 w-5" /> : <ArrowDownRight className="h-5 w-5" />}
            {up ? "+" : "-"}${Math.abs(unrealizedPnl).toFixed(2)}
          </div>
          <div className={`num text-sm font-medium ${up ? "text-emerald-600" : "text-muted-foreground"}`}>
            {up ? "+" : ""}
            {changePercent.toFixed(2)}%
          </div>
        </div>
      </div>
    </Card>
  )
}
