import { createFileRoute } from "@tanstack/react-router"
import { MonitoringWall } from "@/components/monitoring/monitoring-wall"
import { AlertDashboard } from "@/components/price-alerts/alerts-page"
import { useWalletData } from "@/hooks/use-wallet-data"

export const Route = createFileRoute("/_dashboard/monitor")({
  component: MonitorPage,
})

function MonitorPage() {
  const { positions } = useWalletData()
  const symbols = positions.map((p) => p.symbol)

  return (
    <div className="space-y-6">
      <MonitoringWall />
      <AlertDashboard compact positionSymbols={symbols} />
    </div>
  )
}
