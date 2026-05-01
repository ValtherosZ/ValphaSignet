import { createFileRoute } from "@tanstack/react-router"
import { AlertsPage } from "@/components/price-alerts/alerts-page"

export const Route = createFileRoute("/_dashboard/alerts")({
  component: AlertsPage,
})
