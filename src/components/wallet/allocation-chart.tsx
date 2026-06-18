import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from "recharts"
import { useWalletContext } from "@/hooks/use-wallet-data"
import { Skeleton } from "@/components/ui/skeleton"

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#94a3b8", "#8b5cf6", "#ec4899", "#06b6d4", "#84cc16"]

export function AllocationChart() {
  const { positions, livePrices, cash, loading } = useWalletContext()

  const positionData = positions.map((p, i) => {
    const price = livePrices[p.symbol] ?? p.average_cost
    return { name: p.symbol, value: price * p.quantity, color: COLORS[i % COLORS.length] }
  })

  const data = cash > 0
    ? [...positionData, { name: "Cash", value: cash, color: "#6b7280" }]
    : positionData

  const total = data.reduce((s, d) => s + d.value, 0)

  if (loading) {
    return (
      <Card>
        <CardHeader><Skeleton className="h-5 w-32" /></CardHeader>
        <CardContent><Skeleton className="h-48 w-full" /></CardContent>
      </Card>
    )
  }

  if (data.length === 0) {
    return (
      <Card>
        <CardHeader><CardTitle className="text-base">Portfolio Allocation</CardTitle></CardHeader>
        <CardContent>
          <div className="text-center py-8 text-muted-foreground">No positions to display</div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Portfolio Allocation</CardTitle></CardHeader>
      <CardContent>
        <div className="flex items-center gap-6">
          <div className="w-48 h-48 flex-shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={70}
                  strokeWidth={2}
                >
                  {data.map((entry, i) => (
                    <Cell key={i} fill={entry.color} stroke="hsl(var(--background))" />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: any) =>
                    `$${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                  }
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex-1 space-y-2">
            {data.map((d) => (
              <div key={d.name} className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full flex-shrink-0"
                    style={{ backgroundColor: d.color }}
                  />
                  <span className="font-medium">{d.name}</span>
                </div>
                <div className="flex items-center gap-3 text-muted-foreground">
                  <span>${d.value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  <span className="w-12 text-right">
                    {total > 0 ? ((d.value / total) * 100).toFixed(1) : "0"}%
                  </span>
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between text-sm font-bold border-t pt-2 mt-2">
              <span>Total</span>
              <span>${total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
