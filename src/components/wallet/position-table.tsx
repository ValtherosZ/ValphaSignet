import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Plus, ArrowUpRight, ArrowDownRight, X } from "lucide-react"
import { useWalletData, type WalletPosition } from "@/hooks/use-wallet-data"

export function PositionTable() {
  const { positions, strategies, livePrices, reload } = useWalletData()
  const [addOpen, setAddOpen] = useState(false)
  const [closeTarget, setCloseTarget] = useState<WalletPosition | null>(null)
  const [editTarget, setEditTarget] = useState<WalletPosition | null>(null)

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Open Positions</CardTitle>
            <CardDescription>Manage your active trades with stop-loss and take-profit</CardDescription>
          </div>
          <Dialog open={addOpen} onOpenChange={setAddOpen}>
            <DialogTrigger asChild>
              <Button size="sm"><Plus className="h-4 w-4 mr-2" />Add Position</Button>
            </DialogTrigger>
            <AddPositionDialog strategies={strategies} onClose={() => { setAddOpen(false); reload() }} />
          </Dialog>
        </CardHeader>
        <CardContent>
          {positions.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <p>No open positions yet.</p>
              <p className="text-sm mt-1">Click "Add Position" to start tracking a trade.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Strategy</TableHead>
                  <TableHead>Entry</TableHead>
                  <TableHead>Current</TableHead>
                  <TableHead>Shares</TableHead>
                  <TableHead>Stop Loss</TableHead>
                  <TableHead>Take Profit</TableHead>
                  <TableHead>R:R</TableHead>
                  <TableHead>P&L</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {positions.map((pos) => {
                  const currentPrice = livePrices[pos.symbol] ?? pos.average_cost
                  const pnl = (currentPrice - pos.average_cost) * pos.quantity
                  const pnlPct = ((currentPrice - pos.average_cost) / pos.average_cost) * 100
                  const strategy = strategies.find((s) => s.id === pos.strategy_id)
                  const rr = calcRR(pos.average_cost, pos.stop_loss, pos.take_profit)

                  return (
                    <TableRow key={pos.id}>
                      <TableCell className="font-medium">{pos.symbol}</TableCell>
                      <TableCell>
                        {strategy && (
                          <Badge variant="outline" className="gap-1">
                            <span className={`h-2 w-2 rounded-full ${strategy.color}`} />
                            {strategy.name}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>${pos.average_cost.toFixed(2)}</TableCell>
                      <TableCell className="font-medium">${currentPrice.toFixed(2)}</TableCell>
                      <TableCell>{pos.quantity}</TableCell>
                      <TableCell>
                        {pos.stop_loss ? (
                          <button onClick={() => setEditTarget(pos)} className="text-red-500 hover:underline cursor-pointer">
                            ${pos.stop_loss!.toFixed(2)}
                          </button>
                        ) : (
                          <button onClick={() => setEditTarget(pos)} className="text-muted-foreground hover:underline cursor-pointer text-xs">
                            Set SL
                          </button>
                        )}
                      </TableCell>
                      <TableCell>
                        {pos.take_profit ? (
                          <button onClick={() => setEditTarget(pos)} className="text-green-500 hover:underline cursor-pointer">
                            ${pos.take_profit!.toFixed(2)}
                          </button>
                        ) : (
                          <button onClick={() => setEditTarget(pos)} className="text-muted-foreground hover:underline cursor-pointer text-xs">
                            Set TP
                          </button>
                        )}
                      </TableCell>
                      <TableCell>
                        {rr ? (
                          <Badge variant={rr >= 2 ? "default" : rr >= 1 ? "secondary" : "destructive"}>
                            {rr.toFixed(1)}:1
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground text-xs">--</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className={`flex items-center ${pnl >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {pnl >= 0 ? <ArrowUpRight className="h-3 w-3 mr-1" /> : <ArrowDownRight className="h-3 w-3 mr-1" />}
                          ${Math.abs(pnl).toFixed(2)} ({pnlPct >= 0 ? "+" : ""}{pnlPct.toFixed(1)}%)
                        </div>
                      </TableCell>
                      <TableCell>
                        <Button variant="ghost" size="icon" onClick={() => setCloseTarget(pos)}>
                          <X className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!closeTarget} onOpenChange={(open) => { if (!open) setCloseTarget(null) }}>
        {closeTarget && (
          <ClosePositionDialog position={closeTarget} livePrice={livePrices[closeTarget.symbol] ?? closeTarget.average_cost} onClose={() => { setCloseTarget(null); reload() }} />
        )}
      </Dialog>

      <Dialog open={!!editTarget} onOpenChange={(open) => { if (!open) setEditTarget(null) }}>
        {editTarget && (
          <EditSLTPDialog position={editTarget} onClose={() => { setEditTarget(null); reload() }} />
        )}
      </Dialog>
    </>
  )
}

function calcRR(entry: number, sl: number | null, tp: number | null): number | null {
  if (!sl || !tp) return null
  const risk = Math.abs(entry - sl)
  const reward = Math.abs(tp - entry)
  if (risk === 0) return null
  return reward / risk
}

function AddPositionDialog({ strategies, onClose }: { strategies: { id: string; name: string }[]; onClose: () => void }) {
  const [symbol, setSymbol] = useState("")
  const [entryPrice, setEntryPrice] = useState("")
  const [shares, setShares] = useState("")
  const [stopLoss, setStopLoss] = useState("")
  const [takeProfit, setTakeProfit] = useState("")
  const [strategyId, setStrategyId] = useState(strategies[0]?.id ?? "")
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!symbol || !entryPrice || !shares) return
    setSaving(true)
    try {
      await fetch("/api/assets", {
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
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Add Position</DialogTitle>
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
          <Button type="submit" disabled={saving}>Open Position</Button>
        </DialogFooter>
      </form>
    </>
  )
}

function ClosePositionDialog({ position, livePrice, onClose }: { position: WalletPosition; livePrice: number; onClose: () => void }) {
  const pnl = (livePrice - position.average_cost) * position.quantity
  const pnlPct = ((livePrice - position.average_cost) / position.average_cost) * 100
  const [closing, setClosing] = useState(false)

  const handleClose = async () => {
    setClosing(true)
    try {
      await fetch("/api/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "close", id: position.id, exitPrice: livePrice }),
      })
      onClose()
    } finally {
      setClosing(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Close Position</DialogTitle>
        <DialogDescription>Confirm closing your {position.symbol} position</DialogDescription>
      </DialogHeader>
      <div className="space-y-3 py-4">
        <div className="flex justify-between"><span className="text-muted-foreground">Symbol</span><span className="font-medium">{position.symbol}</span></div>
        <div className="flex justify-between"><span className="text-muted-foreground">Entry Price</span><span>${position.average_cost.toFixed(2)}</span></div>
        <div className="flex justify-between"><span className="text-muted-foreground">Exit Price</span><span>${livePrice.toFixed(2)}</span></div>
        <div className="flex justify-between"><span className="text-muted-foreground">Shares</span><span>{position.quantity}</span></div>
        <div className="flex justify-between border-t pt-3">
          <span className="font-medium">P&L</span>
          <span className={`font-bold ${pnl >= 0 ? "text-green-600" : "text-red-600"}`}>
            {pnl >= 0 ? "+" : ""}${pnl.toFixed(2)} ({pnlPct >= 0 ? "+" : ""}{pnlPct.toFixed(1)}%)
          </span>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant={pnl >= 0 ? "default" : "destructive"} onClick={handleClose} disabled={closing}>
          Close Position
        </Button>
      </DialogFooter>
    </>
  )
}

function EditSLTPDialog({ position, onClose }: { position: WalletPosition; onClose: () => void }) {
  const [sl, setSl] = useState(position.stop_loss?.toString() ?? "")
  const [tp, setTp] = useState(position.take_profit?.toString() ?? "")

  const handleSave = async () => {
    await fetch("/api/assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update",
        id: position.id,
        updates: {
          stop_loss: sl ? parseFloat(sl) : null,
          take_profit: tp ? parseFloat(tp) : null,
        },
      }),
    })
    onClose()
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Edit Stop-Loss / Take-Profit</DialogTitle>
        <DialogDescription>{position.symbol} — Entry: ${position.average_cost.toFixed(2)}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4 py-4">
        <div className="space-y-2">
          <label className="text-sm font-medium">Stop Loss</label>
          <Input type="number" step="0.01" placeholder="Optional" value={sl} onChange={(e) => setSl(e.target.value)} />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium">Take Profit</label>
          <Input type="number" step="0.01" placeholder="Optional" value={tp} onChange={(e) => setTp(e.target.value)} />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSave}>Save</Button>
      </DialogFooter>
    </>
  )
}
