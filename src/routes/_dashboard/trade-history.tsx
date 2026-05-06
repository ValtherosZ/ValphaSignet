import { createFileRoute } from "@tanstack/react-router"
import { WalletDataProvider } from "@/hooks/use-wallet-data"
import { TradeHistoryPage } from "@/components/wallet/trade-history-page"

export const Route = createFileRoute("/_dashboard/trade-history")({
  component: () => (
    <WalletDataProvider>
      <TradeHistoryPage />
    </WalletDataProvider>
  ),
})
