import { createFileRoute } from "@tanstack/react-router"
import { MonitoringWall } from "@/components/monitoring/monitoring-wall"
import { AlertDashboard } from "@/components/price-alerts/alerts-page"

export const Route = createFileRoute("/_dashboard/monitor")({
  component: MonitorPage,
})

function MonitorPage() {
  return (
    <div className="space-y-6">
      <MonitoringWall />
      <AlertDashboard compact />
    </div>
  )
}
