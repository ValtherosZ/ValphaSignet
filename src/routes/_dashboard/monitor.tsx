import { createFileRoute } from "@tanstack/react-router"
import { useState, useEffect, useCallback } from "react"
import { MonitoringWall } from "@/components/monitoring/monitoring-wall"
import { AlertDashboard } from "@/components/price-alerts/alerts-page"

export const Route = createFileRoute("/_dashboard/monitor")({
  component: MonitorPage,
})

function MonitorPage() {
  const [symbols, setSymbols] = useState<string[]>([])

  const loadSymbols = useCallback(async () => {
    try {
      const res = await fetch("/api/assets")
      const data = await res.json()
      setSymbols((data.positions || []).map((a: any) => a.symbol))
    } catch {}
  }, [])

  useEffect(() => { loadSymbols() }, [loadSymbols])

  return (
    <div className="space-y-6">
      <MonitoringWall />
      <AlertDashboard compact positionSymbols={symbols} />
    </div>
  )
}
