import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { toast } from "sonner"
import * as tradeDialog from "@/lib/store/trade-dialog-store"

interface AddPositionFormProps {
  strategies: { id: string; name: string }[]
  onClose: () => void
}

export function AddPositionForm({ strategies, onClose }: AddPositionFormProps) {
  const [symbol, setSymbol] = useState("")
  const [entryPrice, setEntryPrice] = useState("")
  const [shares, setShares] = useState("")
  const [stopLoss, setStopLoss] = useState("")
  const [takeProfit, setTakeProfit] = useState("")
  const [strategyId, setStrategyId] = useState(strategies[0]?.id ?? "")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const prefill = tradeDialog.consumePrefillSymbol()
    if (prefill) {
      setSymbol(prefill)
      fetch(`/api/screener?q=${encodeURIComponent(prefill)}`)
        .then((r) => r.json())
        .then((data) => {
          const match = data?.results?.find(
            (r: { symbol: string }) => r.symbol.toUpperCase() === prefill.toUpperCase()
          )
          if (match?.price) setEntryPrice(match.price.toString())
        })
        .catch(() => {})
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!symbol || !entryPrice || !shares) return
    setSaving(true)
    try {
      const res = await fetch("/api/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: symbol.toUpperCase(),
          average_cost: parseFloat(entryPrice),
          quantity: parseInt(shares),
          stop_loss: stopLoss ? parseFloat(stopLoss) : null,
          take_profit: takeProfit ? parseFloat(takeProfit) : null,
          strategy_id: strategyId || null,
        }),
      })
      if (res.ok) {
        toast.success(`Opened ${symbol.toUpperCase()} position`)
        onClose()
      } else {
        toast.error("Failed to open position")
      }
    } catch {
      toast.error("Failed to open position")
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>New Trade</DialogTitle>
        <DialogDescription>Open a new trading position</DialogDescription>
      </DialogHeader>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Symbol</label>
            <Input placeholder="AAPL" value={symbol} onChange={(e) => setSymbol(e.target.value)} />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Strategy</label>
            <Select value={strategyId} onValueChange={setStrategyId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {strategies.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Entry Price</label>
            <Input type="number" step="0.01" placeholder="150.00" value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)} />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Shares</label>
            <Input type="number" placeholder="100" value={shares} onChange={(e) => setShares(e.target.value)} />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Stop Loss</label>
            <Input type="number" step="0.01" placeholder="Optional" value={stopLoss} onChange={(e) => setStopLoss(e.target.value)} />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Take Profit</label>
            <Input type="number" step="0.01" placeholder="Optional" value={takeProfit} onChange={(e) => setTakeProfit(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>Open Position</Button>
        </DialogFooter>
      </form>
    </>
  )
}
