import { createFileRoute } from "@tanstack/react-router"
import { AlertDashboard } from "@/components/price-alerts/alerts-page"
import { useWalletData } from "@/hooks/use-wallet-data"

export const Route = createFileRoute("/_dashboard/alerts")({
  component: AlertsPage,
})

function AlertsPage() {
  const { positions } = useWalletData()
  const symbols = positions.map((p) => p.symbol)
  return <AlertDashboard positionSymbols={symbols} />
}
