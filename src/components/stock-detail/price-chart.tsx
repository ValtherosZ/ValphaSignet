import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { ResponsiveContainer, ComposedChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Bar } from "recharts"

interface OHLCVCandle {
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

interface PriceChartProps {
  data: OHLCVCandle[]
  loading: boolean
  rangeLabel: string
}

export function PriceChart({ data, loading, rangeLabel }: PriceChartProps) {
  if (loading) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-48" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-[400px] w-full" />
        </CardContent>
      </Card>
    )
  }

  if (data.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Price History</CardTitle>
          <CardDescription>{rangeLabel} daily chart</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-center py-12 text-muted-foreground">No data available</div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Price History</CardTitle>
        <CardDescription>{rangeLabel} daily chart</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-[400px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data}>
              <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
              <YAxis yAxisId="price" tick={{ fontSize: 11 }} domain={["auto", "auto"]} tickFormatter={(v) => `$${v}`} />
              <YAxis yAxisId="volume" orientation="right" tick={{ fontSize: 11 }} tickFormatter={(v) => `${(v / 1e6).toFixed(0)}M`} />
              <Tooltip
                content={({ payload }) => {
                  if (!payload?.length) return null
                  const d = payload[0].payload as OHLCVCandle
                  return (
                    <div className="bg-popover border rounded-lg p-3 text-sm shadow-lg">
                      <div className="font-medium">{d.date}</div>
                      <div>O: ${d.open.toFixed(2)}</div>
                      <div>H: ${d.high.toFixed(2)}</div>
                      <div>L: ${d.low.toFixed(2)}</div>
                      <div>C: ${d.close.toFixed(2)}</div>
                      <div className="text-muted-foreground">Vol: {(d.volume / 1e6).toFixed(1)}M</div>
                    </div>
                  )
                }}
              />
              <Bar yAxisId="volume" dataKey="volume" fill="#94a3b8" opacity={0.3} />
              <Line yAxisId="price" type="monotone" dataKey="close" stroke="#3b82f6" strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  )
}
