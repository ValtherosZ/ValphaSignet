import { createFileRoute } from "@tanstack/react-router"
import { AlertDashboard } from "@/components/price-alerts/alerts-page"

export const Route = createFileRoute("/_dashboard/alerts")({
  component: AlertDashboard,
})
