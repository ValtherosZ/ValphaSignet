import { createFileRoute } from "@tanstack/react-router"
import { TradeCalculator } from "@/components/trade-calculator/trade-calculator"

export const Route = createFileRoute("/_dashboard/calculator")({
  component: TradeCalculator,
})
