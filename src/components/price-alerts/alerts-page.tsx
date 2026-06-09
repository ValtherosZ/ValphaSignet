import { useState, useEffect, useCallback } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { Bell, Plus, Trash2, Pencil, ToggleLeft, ToggleRight, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { StockSearchDropdown } from "@/components/stock-search-dropdown"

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
  last_evaluated_value: number | null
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

interface AlertDashboardProps {
  compact?: boolean
  defaultSymbol?: string
  defaultMetric?: string
  positionSymbols?: string[]
}

export function AlertDashboard({ compact, defaultSymbol, defaultMetric, positionSymbols }: AlertDashboardProps) {
  const [rules, setRules] = useState<AlertRule[]>([])
  const [loading, setLoading] = useState(true)
  const [addOpen, setAddOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<AlertRule | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/alert-rules")
      if (res.ok) setRules(await res.json())
    } catch {}
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const handleToggle = async (rule: AlertRule) => {
    await fetch("/api/alert-rules", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: rule.id, updates: { is_active: !rule.is_active } }),
    })
    setRules((prev) => prev.map((r) => r.id === rule.id ? { ...r, is_active: !r.is_active } : r))
  }

  const handleDelete = async (id: string) => {
    await fetch(`/api/alert-rules?id=${id}`, { method: "DELETE" })
    toast.success("Alert deleted")
    setRules((prev) => prev.filter((r) => r.id !== id))
  }

  if (loading) {
    return (
      <div className="space-y-4">
        {!compact && (
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl md:text-2xl font-bold flex items-center gap-2">
                <Bell className="h-6 w-6" />Price Alerts
              </h1>
              <p className="text-muted-foreground text-sm">Get notified when stocks hit your targets</p>
            </div>
          </div>
        )}
        <div className="text-center py-8 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
          Loading alerts...
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {!compact && (
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl md:text-2xl font-bold flex items-center gap-2">
              <Bell className="h-6 w-6" />Price Alerts
            </h1>
            <p className="text-muted-foreground text-sm">Get notified when stocks hit your targets</p>
          </div>
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4 mr-2" />New Alert
          </Button>
        </div>
      )}

      {compact && (
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold">Alert Rules</h3>
          <Button size="sm" variant="outline" onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4 mr-2" />New Alert
          </Button>
        </div>
      )}

      {rules.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12 text-muted-foreground">
            <Bell className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No alerts configured yet.</p>
            <p className="text-sm mt-1">Click "New Alert" to set up price alerts.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {rules.map((rule) => (
            <AlertRuleCard
              key={rule.id}
              rule={rule}
              onToggle={handleToggle}
              onDelete={handleDelete}
              onEdit={setEditTarget}
            />
          ))}
        </div>
      )}

      <CreateAlertDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onCreated={load}
        defaultSymbol={defaultSymbol}
        defaultMetric={defaultMetric}
        positionSymbols={positionSymbols}
      />

      <EditAlertDialog
        rule={editTarget}
        onClose={() => setEditTarget(null)}
        onSaved={load}
      />
    </div>
  )
}

export function AlertsPage() {
  return <AlertDashboard />
}

function AlertRuleCard({ rule, onToggle, onDelete, onEdit }: {
  rule: AlertRule
  onToggle: (rule: AlertRule) => void
  onDelete: (id: string) => void
  onEdit: (rule: AlertRule) => void
}) {
  return (
    <Card className={!rule.is_active ? "opacity-60" : ""}>
      <CardContent className="pt-4 pb-4">
        <div className="flex items-center justify-between gap-2">
          <div
            className="flex items-center gap-2 flex-wrap min-w-0 cursor-pointer hover:opacity-80 transition-opacity"
            onClick={() => onEdit(rule)}
          >
            <span className="font-bold text-lg">{rule.symbol}</span>
            <Badge variant="outline">{METRIC_LABELS[rule.metric] || rule.metric}</Badge>
            <span className="text-sm text-muted-foreground">{OPERATOR_LABELS[rule.operator] || rule.operator}</span>
            <span className="font-semibold">${rule.threshold.toLocaleString()}</span>
            {rule.last_evaluated_value !== null && (
              <span className="text-xs text-muted-foreground">
                (now: {rule.metric === "price" ? "$" : ""}{rule.last_evaluated_value.toFixed(2)})
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {rule.trigger_count > 0 && (
              <Badge variant="secondary" className="text-xs mr-1 hidden sm:inline-flex">
                Triggered {rule.trigger_count}x
              </Badge>
            )}
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onEdit(rule)}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onToggle(rule)}>
              {rule.is_active
                ? <ToggleRight className="h-5 w-5 text-green-500" />
                : <ToggleLeft className="h-5 w-5 text-muted-foreground" />
              }
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onDelete(rule.id)}>
              <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
            </Button>
          </div>
        </div>
        {rule.last_triggered_at && (
          <div className="text-xs text-muted-foreground mt-1.5 ml-0.5">
            Last triggered: {new Date(rule.last_triggered_at).toLocaleString("en-US")}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function CreateAlertDialog({ open, onOpenChange, onCreated, defaultSymbol, defaultMetric, positionSymbols }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: () => void
  defaultSymbol?: string
  defaultMetric?: string
  positionSymbols?: string[]
}) {
  const [selectedSymbol, setSelectedSymbol] = useState(defaultSymbol ?? "")
  const [searchValue, setSearchValue] = useState("")
  const [metric, setMetric] = useState(defaultMetric ?? "price")
  const [operator, setOperator] = useState("gt")
  const [threshold, setThreshold] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (defaultSymbol) setSelectedSymbol(defaultSymbol)
    if (defaultMetric) setMetric(defaultMetric)
  }, [defaultSymbol, defaultMetric])

  useEffect(() => {
    if (!open) {
      setSelectedSymbol("")
      setSearchValue("")
      setMetric("price")
      setOperator("gt")
      setThreshold("")
    }
  }, [open])

  const handleSave = async () => {
    if (!selectedSymbol || !threshold) return
    setSaving(true)
    try {
      const res = await fetch("/api/alert-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: selectedSymbol.toUpperCase(),
          metric,
          operator,
          threshold: parseFloat(threshold),
          channels: ["in_app"],
          cooldown_minutes: 60,
        }),
      })
      if (res.ok) {
        toast.success(`Alert set for ${selectedSymbol.toUpperCase()}`)
        onOpenChange(false)
        onCreated()
      } else {
        toast.error("Failed to create alert")
      }
    } catch {
      toast.error("Failed to create alert")
    } finally {
      setSaving(false)
    }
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
            {selectedSymbol ? (
              <div className="flex items-center gap-2">
                <Badge variant="default" className="text-sm">{selectedSymbol}</Badge>
                <button
                  className="text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => { setSelectedSymbol(""); setSearchValue("") }}
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="relative z-50">
                <StockSearchDropdown
                  value={searchValue}
                  onChange={setSearchValue}
                  onStockSelect={(r) => {
                    setSelectedSymbol(r.symbol)
                    setSearchValue("")
                  }}
                />
              </div>
            )}
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>or type manually:</span>
              <input
                className="h-6 w-24 rounded border bg-transparent px-1.5 text-xs"
                placeholder="AAPL"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    const v = (e.target as HTMLInputElement).value.trim().toUpperCase()
                    if (v) setSelectedSymbol(v)
                  }
                }}
              />
            </div>
            {positionSymbols && positionSymbols.length > 0 && !selectedSymbol && (
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">From your portfolio:</p>
                <div className="flex flex-wrap gap-1.5">
                  {positionSymbols.map((sym) => (
                    <Badge
                      key={sym}
                      variant="outline"
                      className="cursor-pointer hover:bg-accent transition-colors"
                      onClick={() => setSelectedSymbol(sym)}
                    >
                      {sym}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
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
            Alert: <strong>{selectedSymbol || "???"}</strong> {METRIC_LABELS[metric]} {OPERATOR_LABELS[operator].toLowerCase()} <strong>{threshold ? (metric === "price" || metric === "market_cap" ? `$${threshold}` : threshold) : "???"}</strong>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving || !selectedSymbol || !threshold}>Create Alert</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function EditAlertDialog({ rule, onClose, onSaved }: {
  rule: AlertRule | null
  onClose: () => void
  onSaved: () => void
}) {
  const [metric, setMetric] = useState("")
  const [operator, setOperator] = useState("")
  const [threshold, setThreshold] = useState("")
  const [cooldown, setCooldown] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (rule) {
      setMetric(rule.metric)
      setOperator(rule.operator)
      setThreshold(rule.threshold.toString())
      setCooldown(rule.cooldown_minutes.toString())
    }
  }, [rule])

  if (!rule) return null

  const handleSave = async () => {
    if (!threshold) return
    setSaving(true)
    try {
      const res = await fetch("/api/alert-rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: rule.id,
          updates: {
            metric,
            operator,
            threshold: parseFloat(threshold),
            cooldown_minutes: parseInt(cooldown) || 60,
          },
        }),
      })
      if (res.ok) {
        toast.success(`Alert for ${rule.symbol} updated`)
        onClose()
        onSaved()
      } else {
        toast.error("Failed to update alert")
      }
    } catch {
      toast.error("Failed to update alert")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={!!rule} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Alert — {rule.symbol}</DialogTitle>
          <DialogDescription>Update alert conditions</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Symbol</span>
            <span className="font-bold">{rule.symbol}</span>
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
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Threshold</label>
              <Input type="number" step="0.01" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Cooldown (min)</label>
              <Input type="number" step="1" value={cooldown} onChange={(e) => setCooldown(e.target.value)} />
            </div>
          </div>
          {rule.last_evaluated_value !== null && (
            <div className="flex justify-between text-sm bg-muted p-3 rounded-lg">
              <span className="text-muted-foreground">Current Value</span>
              <span className="font-medium">{rule.metric === "price" ? "$" : ""}{rule.last_evaluated_value.toFixed(2)}</span>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving || !threshold}>Save Changes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
