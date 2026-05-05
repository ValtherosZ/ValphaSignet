import { createFileRoute } from "@tanstack/react-router"
import { BalanceOverview } from "@/components/wallet/balance-overview"
import { PositionTable } from "@/components/wallet/position-table"
import { StrategyTracker } from "@/components/wallet/strategy-tracker"
import { WalletDataProvider } from "@/hooks/use-wallet-data"

export const Route = createFileRoute("/_dashboard/wallet")({
  component: WalletPage,
})

function WalletPage() {
  return (
    <WalletDataProvider>
      <div className="space-y-8">
        <BalanceOverview />
        <PositionTable />
        <StrategyTracker />
      </div>
    </WalletDataProvider>
  )
}
