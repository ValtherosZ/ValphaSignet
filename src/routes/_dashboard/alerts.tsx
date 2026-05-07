import { createFileRoute } from "@tanstack/react-router"
import { useState, useEffect } from "react"
import { AlertDashboard } from "@/components/price-alerts/alerts-page"

export const Route = createFileRoute("/_dashboard/alerts")({
  component: AlertsPage,
})

function AlertsPage() {
  const [symbols, setSymbols] = useState<string[]>([])

  useEffect(() => {
    fetch("/api/assets")
      .then((r) => r.json())
      .then((data) => {
        setSymbols((data.positions || []).map((a: any) => a.symbol))
      })
      .catch(() => {})
  }, [])

  return <AlertDashboard positionSymbols={symbols} />
}
