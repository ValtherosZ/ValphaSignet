import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { UnifiedFinancialMetrics } from "@/lib/api/data-merger"

function MetricRow({ label, value, fmt }: { label: string; value: number | null; fmt?: (v: number) => string }) {
  const display = value == null ? "--" : fmt ? fmt(value) : value.toLocaleString()
  return (
    <div className="flex items-center justify-between py-2 border-b last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-medium">{display}</span>
    </div>
  )
}

function fmtMoney(v: number): string {
  if (Math.abs(v) >= 1e12) return `$${(v / 1e12).toFixed(2)}T`
  if (Math.abs(v) >= 1e9) return `$${(v / 1e9).toFixed(1)}B`
  if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(1)}M`
  if (Math.abs(v) >= 1e3) return `$${(v / 1e3).toFixed(1)}K`
  return `$${v.toFixed(2)}`
}

function fmtPct(v: number): string {
  return `${(v * 100).toFixed(1)}%`
}

function fmtRatio(v: number): string {
  return v.toFixed(2)
}

export function FinancialMetricsCard({ data, loading }: { data: UnifiedFinancialMetrics | null; loading: boolean }) {
  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="pb-2"><Skeleton className="h-5 w-32" /></CardHeader>
            <CardContent>
              {Array.from({ length: 4 }).map((_, j) => <Skeleton key={j} className="h-8 w-full mb-2" />)}
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  if (!data) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          No financial data available
        </CardContent>
      </Card>
    )
  }

  const dcfUpside = data.dcfUpside
  const dcfColor = dcfUpside == null ? "text-muted-foreground" : dcfUpside >= 0 ? "text-green-600" : "text-muted-foreground"

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Valuation</CardTitle>
        </CardHeader>
        <CardContent>
          <MetricRow label="Market Cap" value={data.marketCap} fmt={fmtMoney} />
          <MetricRow label="P/E Ratio" value={data.peRatio} fmt={fmtRatio} />
          <MetricRow label="EPS (Basic)" value={data.eps} fmt={v => `$${v.toFixed(2)}`} />
          <MetricRow label="DCF Value" value={data.dcfValue} fmt={fmtMoney} />
          <MetricRow label="Current Price" value={data.currentPrice} fmt={v => `$${v.toFixed(2)}`} />
          <div className="flex items-center justify-between py-2">
            <span className="text-sm text-muted-foreground">DCF Upside</span>
            <span className={`text-sm font-semibold ${dcfColor}`}>
              {dcfUpside == null ? "--" : `${dcfUpside >= 0 ? "+" : ""}${dcfUpside.toFixed(1)}%`}
            </span>
          </div>
          {data.ratingRecommendation && (
            <div className="flex items-center justify-between py-2">
              <span className="text-sm text-muted-foreground">Rating</span>
              <span className="text-sm font-semibold">{data.ratingRecommendation} ({data.ratingScore?.toFixed(1)})</span>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Income Statement</CardTitle>
        </CardHeader>
        <CardContent>
          <MetricRow label="Revenue" value={data.revenue} fmt={fmtMoney} />
          <MetricRow label="Gross Profit" value={data.grossProfit} fmt={fmtMoney} />
          <MetricRow label="Operating Income" value={data.operatingIncome} fmt={fmtMoney} />
          <MetricRow label="Net Income" value={data.netIncome} fmt={fmtMoney} />
          <MetricRow label="R&D Expense" value={data.rdExpense} fmt={fmtMoney} />
          <MetricRow label="Gross Margin" value={data.grossMargin} fmt={fmtPct} />
          <MetricRow label="Operating Margin" value={data.operatingMargin} fmt={fmtPct} />
          <MetricRow label="Net Margin" value={data.netMargin} fmt={fmtPct} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Balance Sheet</CardTitle>
        </CardHeader>
        <CardContent>
          <MetricRow label="Total Assets" value={data.totalAssets} fmt={fmtMoney} />
          <MetricRow label="Total Liabilities" value={data.totalLiabilities} fmt={fmtMoney} />
          <MetricRow label="Stockholders Equity" value={data.stockholdersEquity} fmt={fmtMoney} />
          <MetricRow label="Long-Term Debt" value={data.longTermDebt} fmt={fmtMoney} />
          <MetricRow label="Cash" value={data.cash} fmt={fmtMoney} />
          <MetricRow label="Debt-to-Equity" value={data.debtToEquity} fmt={fmtRatio} />
          <MetricRow label="ROE" value={data.returnOnEquity} fmt={fmtPct} />
          <MetricRow label="Shares Outstanding" value={data.sharesOutstanding} fmt={v => `${(v / 1e6).toFixed(0)}M`} />
        </CardContent>
      </Card>
    </div>
  )
}
