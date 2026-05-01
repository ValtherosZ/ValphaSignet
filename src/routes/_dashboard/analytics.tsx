import { createFileRoute } from "@tanstack/react-router"
import { AnalyticsPage } from "@/components/analytics/analytics-page"

export const Route = createFileRoute("/_dashboard/analytics")({
  component: AnalyticsPage,
})
