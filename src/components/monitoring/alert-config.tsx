import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Bell, Plus, Trash2, BellOff } from "lucide-react"
import type { AlertMetric, AlertOperator, AlertChannel } from "@/lib/db/types"

interface AlertRule {
  id: string
  symbol: string
  metric: AlertMetric
  operator: AlertOperator
  threshold: number
  channels: AlertChannel[]
  is_active: boolean
  trigger_count: number
  last_triggered_at: string | null
}

const METRICS: { value: AlertMetric; label: string }[] = [
  { value: "price", label: "Price" },
  { value: "rsi", label: "RSI (14)" },
  { value: "pe_ratio", label: "P/E Ratio" },
  { value: "market_cap", label: "Market Cap" },
  { value: "dividend_yield", label: "Dividend Yield" },
  { value: "change_percent", label: "Change %" },
  { value: "macd_signal", label: "MACD Signal" },
]

const OPERATORS: { value: AlertOperator; label: string }[] = [
  { value: "gt", label: "Greater than (>)" },
  { value: "lt", label: "Less than (<)" },
  { value: "gte", label: "Greater or equal (>=)" },
  { value: "lte", label: "Less or equal (<=)" },
]

const CHANNELS: { value: AlertChannel; label: string }[] = [
  { value: "in_app", label: "In-App" },
  { value: "discord", label: "Discord" },
  { value: "line", label: "Line Notify" },
]

export function AlertConfigModal({ open, onOpenChange, symbols }: { open: boolean; onOpenChange: (o: boolean) => void; symbols: string[] }) {
  const [symbol, setSymbol] = useState(symbols[0] || "")
  const [metric, setMetric] = useState<AlertMetric>("price")
  const [operator, setOperator] = useState<AlertOperator>("gt")
  const [threshold, setThreshold] = useState("")
  const [channels, setChannels] = useState<AlertChannel[]>(["in_app"])
  const [saving, setSaving] = useState(false)

  const handleCreate = async () => {
    if (!threshold || !symbol) return
    setSaving(true)
    try {
      await fetch("/api/alert-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol, metric, operator, threshold: parseFloat(threshold), channels }),
      })
      setThreshold("")
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  const toggleChannel = (ch: AlertChannel) => {
    setChannels((prev) => prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch])
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Alert Rule</DialogTitle>
          <DialogDescription>Get notified when a condition is met</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Symbol</label>
              <Select value={symbol} onValueChange={setSymbol}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {symbols.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Metric</label>
              <Select value={metric} onValueChange={(v) => setMetric(v as AlertMetric)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {METRICS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Condition</label>
              <Select value={operator} onValueChange={(v) => setOperator(v as AlertOperator)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {OPERATORS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Threshold</label>
              <Input type="number" step="any" placeholder="e.g. 300" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Notify via</label>
            <div className="flex gap-2">
              {CHANNELS.map((ch) => (
                <Badge
                  key={ch.value}
                  variant={channels.includes(ch.value) ? "default" : "outline"}
                  className="cursor-pointer"
                  onClick={() => toggleChannel(ch.value)}
                >
                  {ch.label}
                </Badge>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleCreate} disabled={!threshold || !symbol || saving}>
            <Plus className="h-4 w-4 mr-2" />Create Alert
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function AlertRulesList() {
  const [rules, setRules] = useState<AlertRule[]>([])
  const [loading, setLoading] = useState(true)

  const loadRules = async () => {
    try {
      const res = await fetch("/api/alert-rules")
      const data = await res.json()
      setRules(data)
    } catch {} finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadRules() }, [])

  const toggleActive = async (id: string, isActive: boolean) => {
    await fetch("/api/alert-rules", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, updates: { is_active: !isActive } }),
    })
    setRules((prev) => prev.map((r) => r.id === id ? { ...r, is_active: !isActive } : r))
  }

  const deleteRule = async (id: string) => {
    await fetch(`/api/alert-rules?id=${id}`, { method: "DELETE" })
    setRules((prev) => prev.filter((r) => r.id !== id))
  }

  if (loading) return <Skeleton className="h-20 w-full" />

  if (rules.length === 0) {
    return <p className="text-sm text-muted-foreground py-4">No alert rules configured yet.</p>
  }

  return (
    <div className="space-y-2">
      {rules.map((rule) => (
        <div key={rule.id} className="flex items-center justify-between p-3 border rounded-lg">
          <div className="flex items-center gap-3">
            <Badge variant={rule.is_active ? "default" : "secondary"}>{rule.symbol}</Badge>
            <span className="text-sm">
              {METRICS.find((m) => m.value === rule.metric)?.label} {OPERATORS.find((o) => o.value === rule.operator)?.label.replace(/\s*\(.*\)/, "")} {rule.threshold}
            </span>
            {rule.trigger_count > 0 && (
              <Badge variant="outline" className="text-xs">{rule.trigger_count} triggered</Badge>
            )}
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" onClick={() => toggleActive(rule.id, rule.is_active)}>
              {rule.is_active ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </Button>
            <Button variant="ghost" size="icon" onClick={() => deleteRule(rule.id)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ))}
    </div>
  )
}

import { Skeleton } from "@/components/ui/skeleton"
