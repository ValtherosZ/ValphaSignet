import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { useRsi, type RsiResponse } from "@/hooks/queries/use-rsi"
import { isGoApiEnabled } from "@/lib/go-api"
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from "recharts"
import { Activity } from "lucide-react"

interface RsiCardProps {
  symbol: string
  period?: number
}

const signalStyles: Record<RsiResponse["signal"], { label: string; className: string }> = {
  oversold: { label: "Oversold", className: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  overbought: { label: "Overbought", className: "bg-red-500/10 text-red-600 dark:text-red-400" },
  neutral: { label: "Neutral", className: "bg-gray-500/10 text-gray-600 dark:text-gray-400" },
}

function valueColor(value: number) {
  if (value >= 70) return "text-red-600 dark:text-red-400"
  if (value <= 30) return "text-emerald-600 dark:text-emerald-400"
  return "text-gray-900 dark:text-gray-100"
}

export function RsiCard({ symbol, period = 14 }: RsiCardProps) {
  const query = useRsi(symbol, period)

  // Service not configured → render nothing so the page stays clean.
  if (!isGoApiEnabled()) return null

  const body = (
    <CardContent>
      {query.isError ? (
        <div className="py-10 text-center text-sm text-muted-foreground">
          RSI unavailable{query.error ? `: ${query.error.message}` : ""}.
        </div>
      ) : query.data ? (
        <RsiBody data={query.data} />
      ) : (
        <Skeleton className="h-[180px] w-full" />
      )}
    </CardContent>
  )

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-emerald-500" />
              RSI ({query.data?.period ?? period})
            </CardTitle>
            <CardDescription>Relative Strength Index — {symbol.toUpperCase()}</CardDescription>
          </div>
          {query.data && (
            <div className="flex items-center gap-3">
              <span className={cn("text-3xl font-bold tracking-tight", valueColor(query.data.value))}>
                {query.data.value.toFixed(1)}
              </span>
              <span
                className={cn(
                  "rounded-md px-2 py-1 text-xs font-medium",
                  signalStyles[query.data.signal].className,
                )}
              >
                {signalStyles[query.data.signal].label}
              </span>
            </div>
          )}
        </div>
      </CardHeader>
      {body}
    </Card>
  )
}

function RsiBody({ data }: { data: RsiResponse }) {
  const series = data.series ?? []
  const lineColor =
    data.value >= 70 ? "#ef4444" : data.value <= 30 ? "#10b981" : "#6b7280"

  return (
    <div className="space-y-3">
      <div className="h-[180px]">
        {series.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 5, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11 }}
                interval="preserveStartEnd"
                minTickGap={32}
              />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} width={28} />
              <Tooltip
                content={({ payload }) => {
                  if (!payload?.length) return null
                  const p = payload[0].payload as RsiResponse["series"][number]
                  return (
                    <div className="bg-popover rounded-lg border p-3 text-sm shadow-lg">
                      <div className="font-medium">{p.date}</div>
                      <div className="text-muted-foreground">Close: ${p.close.toFixed(2)}</div>
                      <div>RSI: {p.rsi.toFixed(2)}</div>
                    </div>
                  )
                }}
              />
              <ReferenceLine y={70} stroke="#ef4444" strokeDasharray="4 4" strokeOpacity={0.5} />
              <ReferenceLine y={30} stroke="#10b981" strokeDasharray="4 4" strokeOpacity={0.5} />
              <Line
                type="monotone"
                dataKey="rsi"
                stroke={lineColor}
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="py-12 text-center text-sm text-muted-foreground">No data available</div>
        )}
      </div>
    </div>
  )
}
