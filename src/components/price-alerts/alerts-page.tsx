import { useState, useEffect, useCallback } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { Bell, Plus, Trash2, ToggleLeft, ToggleRight } from "lucide-react"
import { toast } from "sonner"

interface AlertRule {
  id: string
  symbol: string
  metric: string
  operator: string
  threshold: number
  channels: string[]
  is_active: boolean
  cooldown_minutes: number
  last_triggered_at: string | null
  trigger_count: number
  created_at: string
}

const METRIC_LABELS: Record<string, string> = {
  price: "Price",
  rsi: "RSI",
  pe_ratio: "P/E Ratio",
  market_cap: "Market Cap",
  dividend_yield: "Dividend Yield",
  change_percent: "Change %",
  volume: "Volume",
  macd_signal: "MACD Signal",
}

const OPERATOR_LABELS: Record<string, string> = {
  gt: "Above",
  lt: "Below",
  gte: "Above or Equal",
  lte: "Below or Equal",
  eq: "Equals",
  crosses_above: "Crosses Above",
  crosses_below: "Crosses Below",
}

export function AlertsPage() {
  const [rules, setRules] = useState<AlertRule[]>([])
  const [loading, setLoading] = useState(true)
  const [addOpen, setAddOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/alert-rules")
      if (res.ok) setRules(await res.json())
    } catch {}
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const handleToggle = async (rule: AlertRule) => {
    try {
      await fetch("/api/alert-rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: rule.id, updates: { is_active: !rule.is_active } }),
      })
      load()
    } catch {}
  }

  const handleDelete = async (id: string) => {
    try {
      await fetch(`/api/alert-rules?id=${id}`, { method: "DELETE" })
      toast.success("Alert deleted")
      load()
    } catch {}
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Bell className="h-6 w-6" />Price Alerts
          </h1>
          <p className="text-muted-foreground text-sm">Get notified when stocks hit your targets</p>
        </div>
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4 mr-2" />New Alert
        </Button>
      </div>

      {loading ? (
        <div className="text-center py-12 text-muted-foreground">Loading alerts...</div>
      ) : rules.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12 text-muted-foreground">
            <Bell className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No alerts configured yet.</p>
            <p className="text-sm mt-1">Click "New Alert" to set up price alerts.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {rules.map((rule) => (
            <Card key={rule.id} className={!rule.is_active ? "opacity-60" : ""}>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-lg">{rule.symbol}</span>
                    <Badge variant="outline">{METRIC_LABELS[rule.metric] || rule.metric}</Badge>
                    <span className="text-sm">{OPERATOR_LABELS[rule.operator] || rule.operator}</span>
                    <span className="font-semibold">${rule.threshold.toLocaleString()}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {rule.trigger_count > 0 && (
                      <Badge variant="secondary" className="text-xs">
                        Triggered {rule.trigger_count}x
                      </Badge>
                    )}
                    <Button variant="ghost" size="icon" onClick={() => handleToggle(rule)}>
                      {rule.is_active ? (
                        <ToggleRight className="h-5 w-5 text-green-500" />
                      ) : (
                        <ToggleLeft className="h-5 w-5 text-muted-foreground" />
                      )}
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => handleDelete(rule.id)}>
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                </div>
                {rule.last_triggered_at && (
                  <div className="text-xs text-muted-foreground mt-2">
                    Last triggered: {new Date(rule.last_triggered_at).toLocaleString()}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <NewAlertDialog open={addOpen} onOpenChange={setAddOpen} onCreated={load} />
    </div>
  )
}

function NewAlertDialog({ open, onOpenChange, onCreated }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: () => void
}) {
  const [symbol, setSymbol] = useState("")
  const [metric, setMetric] = useState("price")
  const [operator, setOperator] = useState("gt")
  const [threshold, setThreshold] = useState("")
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    if (!symbol || !threshold) return
    setSaving(true)
    try {
      const res = await fetch("/api/alert-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: symbol.toUpperCase(),
          metric,
          operator,
          threshold: parseFloat(threshold),
          channels: ["in_app"],
          cooldown_minutes: 60,
        }),
      })
      if (res.ok) {
        toast.success(`Alert set for ${symbol.toUpperCase()}`)
        setSymbol("")
        setThreshold("")
        onOpenChange(false)
        onCreated()
      } else {
        toast.error("Failed to create alert")
      }
    } catch {
      toast.error("Failed to create alert")
    }
    setSaving(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New Price Alert</DialogTitle>
          <DialogDescription>Get notified when a condition is met</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Symbol</label>
            <Input placeholder="AAPL" value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Metric</label>
              <Select value={metric} onValueChange={setMetric}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(METRIC_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>{v}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Condition</label>
              <Select value={operator} onValueChange={setOperator}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(OPERATOR_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>{v}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Threshold Value</label>
            <Input type="number" step="0.01" placeholder="e.g. 200.00" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </div>
          <div className="text-sm text-muted-foreground bg-muted p-3 rounded-lg">
            Alert: <strong>{symbol || "???"}</strong> {METRIC_LABELS[metric]} {OPERATOR_LABELS[operator].toLowerCase()} <strong>{threshold ? `$${threshold}` : "???"}</strong>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving || !symbol || !threshold}>Create Alert</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
