import { createFileRoute } from "@tanstack/react-router"
import { useState, useEffect, useCallback } from "react"
import { MonitoringWall } from "@/components/monitoring/monitoring-wall"
import { AlertConfigModal, AlertRulesList } from "@/components/monitoring/alert-config"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Plus, Bell } from "lucide-react"
import { Dialog, DialogTrigger } from "@/components/ui/dialog"

export const Route = createFileRoute("/_dashboard/monitor")({
  component: MonitorPage,
})

function MonitorPage() {
  const [alertOpen, setAlertOpen] = useState(false)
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

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2"><Bell className="h-5 w-5" />Alert Rules</CardTitle>
            <CardDescription>Configure conditions to get notified</CardDescription>
          </div>
          <Dialog open={alertOpen} onOpenChange={setAlertOpen}>
            <DialogTrigger asChild>
              <Button size="sm" variant="outline"><Plus className="h-4 w-4 mr-2" />New Alert</Button>
            </DialogTrigger>
            <AlertConfigModal open={alertOpen} onOpenChange={setAlertOpen} symbols={symbols} />
          </Dialog>
        </CardHeader>
        <CardContent>
          <AlertRulesList />
        </CardContent>
      </Card>
    </div>
  )
}
