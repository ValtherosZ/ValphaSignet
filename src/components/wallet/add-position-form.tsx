import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { toast } from "sonner"
import { AlertCircle } from "lucide-react"
import * as tradeDialog from "@/lib/store/trade-dialog-store"
import { StockSearchDropdown } from "@/components/stock-search-dropdown"

interface AddPositionFormProps {
  strategies: { id: string; name: string }[]
  cash: number
  onClose: () => void
}

export function AddPositionForm({ strategies, cash = 0, onClose }: AddPositionFormProps) {
  const [symbol, setSymbol] = useState("")
  const [searchValue, setSearchValue] = useState("")
  const [entryPrice, setEntryPrice] = useState("")
  const [amount, setAmount] = useState("")
  const [stopLoss, setStopLoss] = useState("")
  const [takeProfit, setTakeProfit] = useState("")
  const [strategyId, setStrategyId] = useState(strategies[0]?.id ?? "")
  const [saving, setSaving] = useState(false)
  const [submitted, setSubmitted] = useState(false)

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

  const price = parseFloat(entryPrice) || 0
  const investAmount = parseFloat(amount) || 0
  const shares = price > 0 ? Math.floor(investAmount / price) : 0
  const actualCost = shares * price
  const exceedsBalance = actualCost > cash && actualCost > 0

  const errors = submitted ? {
    symbol: !symbol.trim() ? "Symbol is required" : "",
    entryPrice: !entryPrice ? "Entry price is required" : price <= 0 ? "Must be greater than 0" : "",
    amount: !amount ? "Amount is required" : investAmount <= 0 ? "Must be greater than 0" : shares < 1 ? "Not enough to buy 1 share ($" + price.toFixed(2) + " needed)" : exceedsBalance ? `Insufficient balance — need $${actualCost.toFixed(2)}, have $${cash.toFixed(2)}` : "",
  } : { symbol: "", entryPrice: "", amount: "" }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (!symbol.trim() || !entryPrice || price <= 0 || !amount || investAmount <= 0 || shares < 1) return
    if (exceedsBalance) return
    setSaving(true)
    try {
      const res = await fetch("/api/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: symbol.toUpperCase(),
          average_cost: price,
          quantity: shares,
          stop_loss: stopLoss ? parseFloat(stopLoss) : null,
          take_profit: takeProfit ? parseFloat(takeProfit) : null,
          strategy_id: strategyId || null,
        }),
      })
      if (res.ok) {
        toast.success(`Opened ${symbol.toUpperCase()} — ${shares} shares @ $${price.toFixed(2)} = $${actualCost.toFixed(2)}`)
        onClose()
      } else {
        const data = await res.json().catch(() => ({}))
        toast.error(data.error || "Failed to open position")
      }
    } catch {
      toast.error("Network error — check your connection")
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
          <div className="space-y-2 relative overflow-visible z-50">
            <label className="text-sm font-medium">Symbol</label>
            <StockSearchDropdown
              value={searchValue}
              onChange={setSearchValue}
              onStockSelect={(r) => {
                setSymbol(r.symbol)
                setEntryPrice(r.price.toString())
              }}
            />
            {symbol ? (
              <p className="text-xs text-muted-foreground">Selected: <span className="font-bold">{symbol}</span></p>
            ) : (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>or type manually:</span>
                <input
                  className="h-6 w-24 rounded border bg-transparent px-1.5 text-xs"
                  placeholder="AAPL"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      const v = (e.target as HTMLInputElement).value.trim().toUpperCase()
                      if (v) setSymbol(v)
                    }
                  }}
                />
              </div>
            )}
            {errors.symbol && <p className="text-xs text-destructive">{errors.symbol}</p>}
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
            <Input
              type="number"
              step="0.01"
              placeholder="Current price"
              value={entryPrice}
              onChange={(e) => setEntryPrice(e.target.value)}
              className={errors.entryPrice ? "border-destructive" : ""}
            />
            {errors.entryPrice && <p className="text-xs text-destructive">{errors.entryPrice}</p>}
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Amount (USD)</label>
            <Input
              type="number"
              step="0.01"
              placeholder="1000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={errors.amount ? "border-destructive" : ""}
            />
            {errors.amount && <p className="text-xs text-destructive">{errors.amount}</p>}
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

        {investAmount > 0 && price > 0 && (
          <div className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${exceedsBalance ? "border-destructive/50 bg-destructive/5" : shares < 1 ? "border-amber-500/50 bg-amber-500/5" : "border-border"}`}>
            <div className="flex items-center gap-2">
              {exceedsBalance && <AlertCircle className="h-4 w-4 text-destructive" />}
              <span className="text-muted-foreground">
                {shares >= 1 ? `${shares} shares × $${price.toFixed(2)}` : "Insufficient for 1 share"}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className={`font-bold ${exceedsBalance ? "text-destructive" : shares < 1 ? "text-amber-600" : ""}`}>
                ${actualCost.toFixed(2)}
              </span>
              <span className="text-xs text-muted-foreground">of ${cash.toFixed(2)} available</span>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving || exceedsBalance || shares < 1 || investAmount <= 0}>Open Position</Button>
        </DialogFooter>
      </form>
    </>
  )
}
