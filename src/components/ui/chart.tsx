import * as React from "react"
import * as RechartsPrimitive from "recharts"

import { cn } from "@/lib/utils"

// Recharts injects `active`/`payload` into the tooltip/legend content at
// runtime, but its TS props don't model them directly. We declare explicit,
// minimal prop types so the wrapper stays fully typed (no `any`).

export type ChartConfig = Record<
  string,
  {
    label?: React.ReactNode
    icon?: React.ComponentType
    color?: string
  }
>

export interface ChartPayloadItem {
  name?: string | number
  value?: number | string | Array<number | string>
  dataKey?: string | number
  color?: string
  payload?: Record<string, unknown>
}

type ChartContextProps = {
  config: ChartConfig
}

const ChartContext = React.createContext<ChartContextProps | null>(null)

function useChart() {
  const ctx = React.useContext(ChartContext)
  if (!ctx) throw new Error("useChart must be used within a <ChartContainer />")
  return ctx
}

interface ChartContainerProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "color"> {
  config: ChartConfig
  children: React.ReactElement
}

const ChartContainer = React.forwardRef<HTMLDivElement, ChartContainerProps>(
  ({ className, children, config, ...props }, ref) => {
    const id = React.useId().replace(/:/g, "")
    return (
      <ChartContext.Provider value={{ config }}>
        <div
          ref={ref}
          data-chart-id={id}
          className={cn("flex aspect-auto justify-center text-xs", className)}
          {...props}
        >
          <ChartStyle id={id} config={config} />
          <RechartsPrimitive.ResponsiveContainer>{children}</RechartsPrimitive.ResponsiveContainer>
        </div>
      </ChartContext.Provider>
    )
  },
)
ChartContainer.displayName = "ChartContainer"

const ChartStyle = ({ id, config }: { id: string; config: ChartConfig }) => {
  const colorConfig = Object.entries(config).filter(([, c]) => c.color)
  if (!colorConfig.length) return null
  return (
    <style
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{
        __html: `[data-chart-id="${id}"]{${colorConfig
          .map(([k, v]) => `--color-${k}:${v.color}`)
          .join(";")}}`,
      }}
    />
  )
}

const ChartTooltip = RechartsPrimitive.Tooltip

interface ChartTooltipContentProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "color"> {
  active?: boolean
  payload?: ChartPayloadItem[]
  indicator?: "dot" | "line" | "dashed"
  hideLabel?: boolean
  nameKey?: string
}

const ChartTooltipContent = React.forwardRef<HTMLDivElement, ChartTooltipContentProps>(
  ({ active, payload, className, indicator = "dot", hideLabel = false, nameKey, ...props }, ref) => {
    const { config } = useChart()
    if (!(active && payload?.length)) return null

    const label = hideLabel ? null : (
      <div className="mb-1.5 font-medium text-foreground">
        {String(payload[0]?.payload?.name ?? payload[0]?.name ?? "")}
      </div>
    )

    return (
      <div
        ref={ref}
        className={cn(
          "grid min-w-[8rem] items-start gap-1.5 rounded-lg border bg-background/95 p-3 text-foreground shadow-xl",
          className,
        )}
        {...props}
      >
        {label}
        <div className="grid gap-1.5">
          {payload.map((item, i) => {
            const key = String(nameKey ?? item.dataKey ?? item.name ?? "value")
            const cfg = config[key] ?? config[String(item.name ?? "")]
            const color = cfg?.color ?? item.color
            const val = typeof item.value === "number" ? item.value.toLocaleString() : item.value
            return (
              <div key={String(item.dataKey ?? i)} className="flex w-full items-center gap-2 text-xs">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
                <span className="text-muted-foreground">{cfg?.label ?? item.name}</span>
                <span className="ml-auto font-mono font-medium tabular-nums">{val}</span>
              </div>
            )
          })}
        </div>
      </div>
    )
  },
)
ChartTooltipContent.displayName = "ChartTooltipContent"

const ChartLegend = RechartsPrimitive.Legend

interface ChartLegendContentProps extends React.HTMLAttributes<HTMLDivElement> {
  payload?: Array<{ value?: string; color?: string; dataKey?: string | number }>
  nameKey?: string
}

const ChartLegendContent = React.forwardRef<HTMLDivElement, ChartLegendContentProps>(
  ({ className, payload, nameKey, ...props }, ref) => {
    const { config } = useChart()
    const items = payload ?? []
    return (
      <div ref={ref} className={cn("flex flex-wrap items-center gap-3 text-xs", className)} {...props}>
        {items.map((item, i) => {
          const key = String(nameKey ?? item.dataKey ?? item.value ?? "value")
          const cfg = config[key] ?? config[String(item.value ?? "")]
          return (
            <div key={String(item.value ?? i)} className="flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: cfg?.color ?? item.color }}
              />
              <span className="text-muted-foreground">{cfg?.label ?? item.value}</span>
            </div>
          )
        })}
      </div>
    )
  },
)
ChartLegendContent.displayName = "ChartLegendContent"

export { ChartContainer, ChartTooltip, ChartTooltipContent, ChartLegend, ChartLegendContent, ChartStyle }
