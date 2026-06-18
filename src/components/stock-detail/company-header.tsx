import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { TrendingUp, TrendingDown, ArrowLeft } from "lucide-react"

interface CompanyHeaderProps {
  symbol: string
  companyName?: string | null
  latestClose?: number
  change?: number
  changePct?: number
  loading?: boolean
  children?: React.ReactNode
}

export function CompanyHeader({ symbol, companyName, latestClose, change = 0, changePct = 0, loading, children }: CompanyHeaderProps) {
  if (loading) {
    return (
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => window.history.back()}><ArrowLeft className="h-4 w-4" /></Button>
          <div>
            <Skeleton className="h-8 w-48 mb-2" />
            <Skeleton className="h-6 w-32" />
          </div>
        </div>
        <Skeleton className="h-8 w-64" />
      </div>
    )
  }

  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => window.history.back()}><ArrowLeft className="h-4 w-4" /></Button>
        <div>
          <h1 className="text-xl md:text-2xl font-bold flex items-center gap-2">
            {symbol}
            {companyName && <span className="text-lg text-muted-foreground font-normal">— {companyName}</span>}
          </h1>
          {latestClose != null && (
            <div className="flex items-center gap-2 mt-1">
              <span className="text-xl font-semibold">${latestClose.toFixed(2)}</span>
              <span className={`flex items-center ${change >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
                {change >= 0 ? <TrendingUp className="h-4 w-4 mr-1" /> : <TrendingDown className="h-4 w-4 mr-1" />}
                {change >= 0 ? "+" : ""}{change.toFixed(2)} ({changePct >= 0 ? "+" : ""}{changePct.toFixed(2)}%)
              </span>
            </div>
          )}
        </div>
      </div>
      {children}
    </div>
  )
}
