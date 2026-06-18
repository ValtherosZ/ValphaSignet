import { ResponsiveContainer, LineChart, Line, YAxis } from "recharts"

export function SparklineChart({ data, color, height = 40 }: { data: number[]; color?: string; height?: number }) {
  if (data.length < 2) {
    return <div className="flex items-center justify-center text-xs text-muted-foreground" style={{ height }}>No data</div>
  }

  const chartData = data.map((price, i) => ({ i, price }))

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={chartData}>
        <YAxis domain={["dataMin", "dataMax"]} hide />
        <Line
          type="monotone"
          dataKey="price"
          stroke={color || (data[data.length - 1] >= data[0] ? "#22c55e" : "#94a3b8")}
          strokeWidth={1.5}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
