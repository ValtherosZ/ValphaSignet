import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Plus, Trophy } from "lucide-react"
import { useWalletContext, signalWalletReload } from "@/hooks/use-wallet-data"
import { useLivePrices } from "@/hooks/use-live-price"
import { Skeleton } from "@/components/ui/skeleton"

const COLORS = ["bg-blue-500", "bg-green-500", "bg-orange-500", "bg-purple-500", "bg-pink-500", "bg-cyan-500", "bg-yellow-500", "bg-red-500"]

export function StrategyTracker() {
  const { strategies, positions, closedTrades, loading } = useWalletContext()
  const [createOpen, setCreateOpen] = useState(false)

  return (
    <>
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Strategies</h3>
          <p className="text-sm text-muted-foreground">Track performance by trading strategy</p>
        </div>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline"><Plus className="h-4 w-4 mr-2" />New Strategy</Button>
          </DialogTrigger>
          <CreateStrategyDialog onClose={() => { setCreateOpen(false); signalWalletReload() }} />
        </Dialog>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Card key={i}>
              <CardHeader className="pb-3"><Skeleton className="h-5 w-24" /></CardHeader>
              <CardContent className="space-y-2"><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-full" /></CardContent>
            </Card>
          ))}
        </div>
      ) : strategies.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          <p>No strategies defined.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {strategies.map((strategy) => (
            <StrategyCard key={strategy.id} strategy={strategy} positions={positions} closedTrades={closedTrades} />
          ))}
        </div>
      )}
    </>
  )
}

function StrategyCard({ strategy, positions, closedTrades }: { strategy: any; positions: any[]; closedTrades: any[] }) {
  const stratPositions = positions.filter((p) => p.strategy_id === strategy.id)
  const stratTrades = closedTrades.filter((t) => t.strategy_id === strategy.id)
  const wins = stratTrades.filter((t) => t.pnl > 0).length
  const total = stratTrades.length
  const winRate = total > 0 ? (wins / total) * 100 : 0
  const avgReturn = total > 0 ? stratTrades.reduce((s, t) => s + t.pnl_percent, 0) / total : 0
  const realizedPnL = stratTrades.reduce((s, t) => s + t.pnl, 0)

  const symbols = stratPositions.map((p) => p.symbol)
  const livePrices = useLivePrices(symbols)
  const unrealizedPnL = stratPositions.reduce((s, p) => {
    const price = livePrices[p.symbol] ?? p.average_cost
    return s + (price - p.average_cost) * p.quantity
  }, 0)

  const winRateColor = winRate >= 60 ? "text-green-600" : winRate >= 40 ? "text-yellow-600" : "text-red-600"

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <span className={`h-3 w-3 rounded-full ${strategy.color}`} />
          <CardTitle className="text-base">{strategy.name}</CardTitle>
        </div>
        {strategy.description && <CardDescription>{strategy.description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="text-muted-foreground">Open Positions</div>
          <div className="font-medium text-right">{stratPositions.length}</div>
          <div className="text-muted-foreground">Closed Trades</div>
          <div className="font-medium text-right">{total}</div>
          <div className="text-muted-foreground flex items-center gap-1">
            <Trophy className="h-3 w-3" />Win Rate
          </div>
          <div className={`font-medium text-right ${winRateColor}`}>
            {total > 0 ? `${winRate.toFixed(0)}%` : "--"}
          </div>
          <div className="text-muted-foreground">Avg Return</div>
          <div className={`font-medium text-right ${avgReturn >= 0 ? "text-green-600" : "text-red-600"}`}>
            {total > 0 ? `${avgReturn >= 0 ? "+" : ""}${avgReturn.toFixed(1)}%` : "--"}
          </div>
        </div>
        <div className="flex items-center justify-between border-t pt-3">
          <span className="text-sm text-muted-foreground">Total P&L</span>
          <span className={`font-bold ${(realizedPnL + unrealizedPnL) >= 0 ? "text-green-600" : "text-red-600"}`}>
            {(realizedPnL + unrealizedPnL) >= 0 ? "+" : ""}${(realizedPnL + unrealizedPnL).toFixed(2)}
          </span>
        </div>
        {stratPositions.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1">
            {stratPositions.map((p) => (
              <Badge key={p.id} variant="outline" className="text-xs">{p.symbol}</Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function CreateStrategyDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [color, setColor] = useState(COLORS[0])

  return (
    <>
      <DialogHeader>
        <DialogTitle>Create Strategy</DialogTitle>
        <DialogDescription>Define a new trading strategy to tag your positions</DialogDescription>
      </DialogHeader>
      <div className="space-y-4 py-4">
        <div className="space-y-2">
          <label className="text-sm font-medium">Name</label>
          <Input placeholder="e.g. Momentum Scalp" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium">Description</label>
          <Input placeholder="Optional description" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium">Color</label>
          <div className="flex gap-2">
            {COLORS.map((c) => (
              <button key={c} onClick={() => setColor(c)} className={`h-6 w-6 rounded-full ${c} ${color === c ? "ring-2 ring-offset-2 ring-primary" : ""} cursor-pointer`} />
            ))}
          </div>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={async () => {
          if (!name.trim()) return
          await fetch("/api/assets", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "createStrategy", name: name.trim(), description, color }),
          })
          onClose()
        }}>Create</Button>
      </DialogFooter>
    </>
  )
}
