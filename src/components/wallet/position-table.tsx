import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Plus, ArrowUpRight, ArrowDownRight, X } from "lucide-react"
import { useWalletContext, type WalletPosition, useStaleSymbols } from "@/hooks/use-wallet-data"
import { invalidatePortfolio, optimisticallyRemovePosition, restorePortfolio } from "@/hooks/use-wallet-data"
import { serverFnHeaders } from "@/hooks/use-wallet-data"
import { AddPositionForm } from "@/components/wallet/add-position-form"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "sonner"
import { closePosition, updatePosition } from "@/lib/server/mutations"

export function PositionTable() {
  const { positions, strategies, livePrices, loading, cash } = useWalletContext()
  const staleSymbols = useStaleSymbols()
  const [addOpen, setAddOpen] = useState(false)
  const [closeTarget, setCloseTarget] = useState<WalletPosition | null>(null)
  const [editTarget, setEditTarget] = useState<WalletPosition | null>(null)

  const totalPnL = positions.reduce((sum, pos) => {
    const currentPrice = livePrices[pos.symbol] ?? pos.average_cost
    return sum + (currentPrice - pos.average_cost) * pos.quantity
  }, 0)

  const totalValue = positions.reduce((sum, pos) => {
    const currentPrice = livePrices[pos.symbol] ?? pos.average_cost
    return sum + currentPrice * pos.quantity
  }, 0)

  return (
    <TooltipProvider>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Open Positions</CardTitle>
            <CardDescription>Manage your active trades with stop-loss and take-profit</CardDescription>
          </div>
          <Dialog open={addOpen} onOpenChange={setAddOpen}>
            <Button size="sm" onClick={() => setAddOpen(true)}><Plus className="h-4 w-4 mr-2" />Add Position</Button>
            <DialogContent>
              <AddPositionForm strategies={strategies} cash={cash} onClose={() => { setAddOpen(false); invalidatePortfolio() }} />
            </DialogContent>
          </Dialog>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex gap-4"><Skeleton className="h-4 w-16" /><Skeleton className="h-4 w-20" /><Skeleton className="h-4 w-16" /><Skeleton className="h-4 w-16" /><Skeleton className="h-4 w-12" /><Skeleton className="h-4 w-16" /><Skeleton className="h-4 w-16" /><Skeleton className="h-4 w-12" /><Skeleton className="h-4 w-20" /><Skeleton className="h-4 w-8" /></div>
              ))}
            </div>
          ) : positions.length === 0 ? (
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
                {positions.map((pos, idx) => {
                  const isStale = staleSymbols.includes(pos.symbol)
                  const currentPrice = livePrices[pos.symbol] ?? pos.average_cost
                  const pnl = (currentPrice - pos.average_cost) * pos.quantity
                  const pnlPct = pos.average_cost > 0 ? ((currentPrice - pos.average_cost) / pos.average_cost) * 100 : 0
                  const strategy = strategies.find((s) => s.id === pos.strategy_id)
                  const rr = calcRR(pos.average_cost, pos.stop_loss, pos.take_profit)
                  const slRisk = pos.stop_loss ? Math.abs(pos.average_cost - pos.stop_loss) * pos.quantity : null
                  const tpGain = pos.take_profit ? Math.abs(pos.take_profit - pos.average_cost) * pos.quantity : null

                  return (
                    <TableRow key={pos.id} className={`${isStale ? "opacity-60" : ""} ${idx % 2 === 1 ? "bg-muted/30" : ""}`}>
                      <TableCell className="font-medium">
                        {pos.symbol}
                        {isStale && (
                          <span className="ml-1.5 text-[10px] bg-orange-500/20 text-orange-600 dark:text-orange-400 px-1 rounded font-medium">
                            STALE
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {strategy && (
                          <Badge variant="outline" className="gap-1">
                            <span className={`h-2 w-2 rounded-full ${strategy.color}`} />
                            {strategy.name}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <button onClick={() => setEditTarget(pos)} className="hover:underline cursor-pointer">
                          ${pos.average_cost.toFixed(2)}
                        </button>
                      </TableCell>
                      <TableCell className="font-medium">${currentPrice.toFixed(2)}</TableCell>
                      <TableCell>
                        <button onClick={() => setEditTarget(pos)} className="hover:underline cursor-pointer">
                          {pos.quantity}
                        </button>
                      </TableCell>
                      <TableCell>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            {pos.stop_loss ? (
                              <button onClick={() => setEditTarget(pos)} className="text-muted-foreground hover:underline cursor-pointer">
                                ${pos.stop_loss.toFixed(2)}
                              </button>
                            ) : (
                              <button onClick={() => setEditTarget(pos)} className="text-muted-foreground hover:underline cursor-pointer text-xs">
                                Set SL
                              </button>
                            )}
                          </TooltipTrigger>
                          {slRisk !== null && (
                            <TooltipContent>
                              <p>Max Risk: -${slRisk.toFixed(2)}</p>
                            </TooltipContent>
                          )}
                        </Tooltip>
                      </TableCell>
                      <TableCell>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            {pos.take_profit ? (
                              <button onClick={() => setEditTarget(pos)} className="text-green-500 hover:underline cursor-pointer">
                                ${pos.take_profit.toFixed(2)}
                              </button>
                            ) : (
                              <button onClick={() => setEditTarget(pos)} className="text-muted-foreground hover:underline cursor-pointer text-xs">
                                Set TP
                              </button>
                            )}
                          </TooltipTrigger>
                          {tpGain !== null && (
                            <TooltipContent>
                              <p>Target Gain: +${tpGain.toFixed(2)}</p>
                            </TooltipContent>
                          )}
                        </Tooltip>
                      </TableCell>
                      <TableCell>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            {rr ? (
                              <Badge variant={rr >= 2 ? "default" : rr >= 1 ? "secondary" : "destructive"} className="cursor-default">
                                {rr.toFixed(1)}:1
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground text-xs">--</span>
                            )}
                          </TooltipTrigger>
                          {rr && pos.stop_loss && pos.take_profit && (
                            <TooltipContent>
                              <p>Risk ${Math.abs(pos.average_cost - pos.stop_loss).toFixed(2)}/share</p>
                              <p>Reward ${Math.abs(pos.take_profit - pos.average_cost).toFixed(2)}/share</p>
                            </TooltipContent>
                          )}
                        </Tooltip>
                      </TableCell>
                      <TableCell>
                        <div className={`flex items-center ${pnl >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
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
                <TableRow className="border-t-2 bg-muted/20 font-medium">
                  <TableCell>Total ({positions.length})</TableCell>
                  <TableCell></TableCell>
                  <TableCell></TableCell>
                  <TableCell>${totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                  <TableCell>{positions.reduce((s, p) => s + p.quantity, 0)}</TableCell>
                  <TableCell></TableCell>
                  <TableCell></TableCell>
                  <TableCell></TableCell>
                  <TableCell>
                    <div className={`flex items-center ${totalPnL >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
                      {totalPnL >= 0 ? <ArrowUpRight className="h-3 w-3 mr-1" /> : <ArrowDownRight className="h-3 w-3 mr-1" />}
                      ${Math.abs(totalPnL).toFixed(2)}
                    </div>
                  </TableCell>
                  <TableCell></TableCell>
                </TableRow>
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!closeTarget} onOpenChange={(open) => { if (!open) setCloseTarget(null) }}>
        {closeTarget && (
          <ClosePositionDialog position={closeTarget} livePrice={livePrices[closeTarget.symbol] ?? closeTarget.average_cost} onClose={() => setCloseTarget(null)} />
        )}
      </Dialog>

      <Dialog open={!!editTarget} onOpenChange={(open) => { if (!open) setEditTarget(null) }}>
        {editTarget && (
          <EditPositionDialog
            position={editTarget}
            strategies={strategies}
            onClose={() => { setEditTarget(null); invalidatePortfolio() }}
          />
        )}
      </Dialog>
    </TooltipProvider>
  )
}

function calcRR(entry: number, sl: number | null, tp: number | null): number | null {
  if (!sl || !tp) return null
  const risk = Math.abs(entry - sl)
  const reward = Math.abs(tp - entry)
  if (risk === 0) return null
  return reward / risk
}

function ClosePositionDialog({ position, livePrice, onClose }: { position: WalletPosition; livePrice: number; onClose: () => void }) {
  const pnl = (livePrice - position.average_cost) * position.quantity
  const pnlPct = position.average_cost > 0 ? ((livePrice - position.average_cost) / position.average_cost) * 100 : 0

  const handleClose = async () => {
    // Optimistic: remove the position and close the dialog instantly, then run
    // the server work in the background. The UI feels immediate; we reconcile on
    // success and roll back on failure.
    const prev = optimisticallyRemovePosition(position.id, livePrice * position.quantity)
    onClose()
    try {
      await (closePosition as any)({ headers: serverFnHeaders(), data: { id: position.id, exitPrice: livePrice } })
      invalidatePortfolio() // reconcile with authoritative server state
    } catch (e: any) {
      restorePortfolio(prev) // put the position back — the close didn't happen
      const detail = e?.message || (typeof e === "string" ? e : JSON.stringify(e))
      console.error("[close-position] failed:", e)
      toast.error(`Failed to close position: ${detail || "unknown error"}`)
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
          <span className={`font-bold ${pnl >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
            {pnl >= 0 ? "+" : ""}${pnl.toFixed(2)} ({pnlPct >= 0 ? "+" : ""}{pnlPct.toFixed(1)}%)
          </span>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant={pnl >= 0 ? "default" : "destructive"} onClick={handleClose}>
          Close Position
        </Button>
      </DialogFooter>
    </>
  )
}

function EditPositionDialog({ position, strategies, onClose }: { position: WalletPosition; strategies: { id: string; name: string }[]; onClose: () => void }) {
  const [entryPrice, setEntryPrice] = useState(position.average_cost.toString())
  const [quantity, setQuantity] = useState(position.quantity.toString())
  const [strategyId, setStrategyId] = useState(position.strategy_id ?? "")
  const [sl, setSl] = useState(position.stop_loss?.toString() ?? "")
  const [tp, setTp] = useState(position.take_profit?.toString() ?? "")
  const [notes, setNotes] = useState(position.notes ?? "")
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    setSaving(true)
    try {
      await (updatePosition as any)({
        headers: serverFnHeaders(),
        data: {
          id: position.id,
          updates: {
            average_cost: parseFloat(entryPrice) || position.average_cost,
            quantity: parseInt(quantity) || position.quantity,
            strategy_id: strategyId || null,
            stop_loss: sl ? parseFloat(sl) : null,
            take_profit: tp ? parseFloat(tp) : null,
            notes: notes || null,
          },
        },
      })
      toast.success(`${position.symbol} position updated`)
      onClose()
    } catch {
      toast.error("Failed to update position")
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Edit Position</DialogTitle>
        <DialogDescription>{position.symbol}</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-4 py-4">
        <div className="space-y-2">
          <label className="text-sm font-medium">Entry Price</label>
          <Input type="number" step="0.01" value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)} />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium">Quantity</label>
          <Input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium">Strategy</label>
          <Select value={strategyId} onValueChange={setStrategyId}>
            <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
            <SelectContent>
              {strategies.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium">Notes</label>
          <Input placeholder="Optional" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium text-muted-foreground">Stop Loss</label>
          <Input type="number" step="0.01" placeholder="Optional" value={sl} onChange={(e) => setSl(e.target.value)} />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium text-green-500">Take Profit</label>
          <Input type="number" step="0.01" placeholder="Optional" value={tp} onChange={(e) => setTp(e.target.value)} />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSave} disabled={saving}>Save Changes</Button>
      </DialogFooter>
    </>
  )
}
