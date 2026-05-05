import { createFileRoute } from "@tanstack/react-router"
import { BalanceTrackerPage } from "@/components/account-balance/balance-tracker-page"

export const Route = createFileRoute("/_dashboard/account-balance")({
  component: BalanceTrackerPage,
})
