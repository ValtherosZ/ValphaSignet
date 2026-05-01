import { createFileRoute, Link } from "@tanstack/react-router"
import { StockDetailPage } from "@/components/stock-detail/stock-detail-page"

export const Route = createFileRoute("/_dashboard/stock/$symbol")({
  component: StockDetailPage,
})
