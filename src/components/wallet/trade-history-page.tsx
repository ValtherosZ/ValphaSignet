import { useState, useMemo } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ArrowUpRight, ArrowDownRight, Trash2, History, Minus, X } from "lucide-react"
import { useWalletContext, invalidatePortfolio, type WalletClosedTrade } from "@/hooks/use-wallet-data"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "sonner"
import { format } from "date-fns"

export function TradeHistoryPage() {
  const { closedTrades, strategies, loading } = useWalletContext()
  const [deleteTarget, setDeleteTarget] = useState<WalletClosedTrade | null>(null)
  const [strategyFilter, setStrategyFilter] = useState<string>("all")
  const [deletingScratch, setDeletingScratch] = useState(false)

  const scratchTrades = useMemo(() => closedTrades.filter((t) => t.pnl === 0), [closedTrades])

  const filtered = useMemo(() => {
    let trades = [...closedTrades]
    if (strategyFilter !== "all") {
      trades = trades.filter((t) => t.strategy_id === strategyFilter)
    }
    return trades.sort((a, b) => new Date(b.closed_at).getTime() - new Date(a.closed_at).getTime())
  }, [closedTrades, strategyFilter])

  const totalPnl = filtered.reduce((sum, t) => sum + t.pnl, 0)
  const wins = filtered.filter((t) => t.pnl > 0).length
  const winRate = filtered.length > 0 ? ((wins / filtered.length) * 100).toFixed(1) : "0.0"

  async function handleDeleteScratchTrades() {
    setDeletingScratch(true)
    try {
      const results = await Promise.allSettled(
        scratchTrades.map((t) =>
          fetch("/api/assets", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "deleteTrade", id: t.id }),
          })
        )
      )
      const deleted = results.filter((r) => r.status === "fulfilled").length
      toast.success(`Deleted ${deleted} scratch trades`)
      invalidatePortfolio()
    } catch {
      toast.error("Failed to delete scratch trades")
    } finally {
      setDeletingScratch(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl md:text-2xl font-bold flex items-center gap-2">
            <History className="h-6 w-6" />
            Trade History
          </h1>
          <p className="text-muted-foreground text-sm">All closed trades sorted by date</p>
        </div>
        <Select value={strategyFilter} onValueChange={setStrategyFilter}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue placeholder="Filter by strategy" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Strategies</SelectItem>
            {strategies.map((s) => (
              <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {scratchTrades.length > 0 && (
          <Button variant="outline" size="sm" onClick={handleDeleteScratchTrades} disabled={deletingScratch} className="text-destructive hover:text-destructive">
            <X className="h-3.5 w-3.5 mr-1.5" />
            {deletingScratch ? "Deleting..." : `Delete ${scratchTrades.length} scratch trades`}
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Trades</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-xl md:text-2xl font-bold">{filtered.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Win Rate</CardDescription>
          </CardHeader>
          <CardContent>
            <p className={`text-xl md:text-2xl font-bold ${parseFloat(winRate) >= 50 ? "text-green-600" : "text-muted-foreground"}`}>
              {winRate}%
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Realized P&L</CardDescription>
          </CardHeader>
          <CardContent>
            <p className={`text-xl md:text-2xl font-bold ${totalPnl >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
              {totalPnl >= 0 ? "+" : ""}${totalPnl.toFixed(2)}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Closed Trades</CardTitle>
          <CardDescription>{filtered.length} trade{filtered.length !== 1 ? "s" : ""} found</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex gap-4">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-4 w-16" />
                  <Skeleton className="h-4 w-12" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-4 w-8" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <History className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No closed trades yet.</p>
              <p className="text-sm mt-1">Closed positions will appear here.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Side</TableHead>
                  <TableHead>Strategy</TableHead>
                  <TableHead>Entry</TableHead>
                  <TableHead>Exit</TableHead>
                  <TableHead>Qty</TableHead>
                  <TableHead>P&L</TableHead>
                  <TableHead>P&L %</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((trade) => {
                  const strategy = strategies.find((s) => s.id === trade.strategy_id)
                  const isWin = trade.pnl > 0
                  const isScratch = trade.pnl === 0

                  return (
                    <TableRow key={trade.id}>
                      <TableCell className="text-muted-foreground text-sm whitespace-nowrap">
                        {new Date(trade.closed_at).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}
                      </TableCell>
                      <TableCell className="font-medium">{trade.symbol}</TableCell>
                      <TableCell>
                        {isScratch ? (
                          <Badge variant="outline" className="gap-1 text-muted-foreground">
                            <Minus className="h-3 w-3" />
                            SCRATCH
                          </Badge>
                        ) : (
                          <Badge variant={isWin ? "default" : "destructive"} className="gap-1">
                            {isWin ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                            {isWin ? "WIN" : "LOSS"}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {strategy ? (
                          <Badge variant="outline" className="gap-1">
                            <span className={`h-2 w-2 rounded-full ${strategy.color}`} />
                            {strategy.name}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground text-xs">--</span>
                        )}
                      </TableCell>
                      <TableCell>${trade.entry_price.toFixed(2)}</TableCell>
                      <TableCell>${trade.exit_price.toFixed(2)}</TableCell>
                      <TableCell>{trade.quantity}</TableCell>
                      <TableCell>
                        {isScratch ? (
                          <Badge variant="outline" className="text-xs text-muted-foreground">$0.00</Badge>
                        ) : (
                          <span className={`font-medium ${isWin ? "text-green-600" : "text-muted-foreground"}`}>
                            {isWin ? "+" : ""}${trade.pnl.toFixed(2)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className={isWin ? "text-green-600" : "text-muted-foreground"}>
                          {trade.pnl_percent >= 0 ? "+" : ""}{trade.pnl_percent.toFixed(1)}%
                        </span>
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => setDeleteTarget(trade)}
                        >
                          <Trash2 className="h-4 w-4" />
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

      <Dialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}>
        {deleteTarget && (
          <DeleteTradeDialog trade={deleteTarget} onClose={() => { setDeleteTarget(null); invalidatePortfolio() }} />
        )}
      </Dialog>
    </div>
  )
}

function DeleteTradeDialog({ trade, onClose }: { trade: WalletClosedTrade; onClose: () => void }) {
  const [deleting, setDeleting] = useState(false)

  const handleDelete = async () => {
    setDeleting(true)
    try {
      const res = await fetch("/api/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deleteTrade", id: trade.id }),
      })
      if (res.ok) {
        toast.success(`${trade.symbol} trade deleted`)
        onClose()
      } else {
        const data = await res.json()
        toast.error(data.error || "Failed to delete trade")
      }
    } catch {
      toast.error("Failed to delete trade")
    } finally {
      setDeleting(false)
    }
  }

  const isWin = trade.pnl >= 0

  return (
    <>
      <DialogHeader>
        <DialogTitle>Delete Trade</DialogTitle>
        <DialogDescription>This will permanently remove this closed trade from your history.</DialogDescription>
      </DialogHeader>
      <div className="space-y-3 py-4">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Symbol</span>
          <span className="font-medium">{trade.symbol}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Entry</span>
          <span>${trade.entry_price.toFixed(2)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Exit</span>
          <span>${trade.exit_price.toFixed(2)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Quantity</span>
          <span>{trade.quantity}</span>
        </div>
        <div className="flex justify-between border-t pt-3">
          <span className="font-medium">P&L</span>
          <span className={`font-bold ${isWin ? "text-green-600" : "text-muted-foreground"}`}>
            {isWin ? "+" : ""}${trade.pnl.toFixed(2)} ({trade.pnl_percent >= 0 ? "+" : ""}{trade.pnl_percent.toFixed(1)}%)
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Closed</span>
          <span>{new Date(trade.closed_at).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}</span>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
          {deleting ? "Deleting..." : "Delete Trade"}
        </Button>
      </DialogFooter>
    </>
  )
}
