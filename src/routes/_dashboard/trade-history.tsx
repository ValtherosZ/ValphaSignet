import { createFileRoute } from "@tanstack/react-router"
import { TradeHistoryPage } from "@/components/wallet/trade-history-page"

export const Route = createFileRoute("/_dashboard/trade-history")({
  component: TradeHistoryPage,
})
