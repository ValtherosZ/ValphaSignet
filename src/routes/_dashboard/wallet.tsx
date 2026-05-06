import { useState } from "react"
import { createFileRoute } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Wallet, Download, DollarSign, AlertCircle, RefreshCw, RotateCcw } from "lucide-react"
import { BalanceOverview } from "@/components/wallet/balance-overview"
import { AllocationChart } from "@/components/wallet/allocation-chart"
import { PositionTable } from "@/components/wallet/position-table"
import { StrategyTracker } from "@/components/wallet/strategy-tracker"
import { WalletDataProvider, useWalletContext, signalWalletReload } from "@/hooks/use-wallet-data"
import { toast } from "sonner"

export const Route = createFileRoute("/_dashboard/wallet")({
  component: WalletPage,
})

function WalletPage() {
  return (
    <WalletDataProvider>
      <WalletContent />
    </WalletDataProvider>
  )
}

function WalletContent() {
  const { positions, closedTrades, strategies, loading, error, reload, cash } = useWalletContext()
  const [adjustCashOpen, setAdjustCashOpen] = useState(false)
  const [setCashOpen, setSetCashOpen] = useState(false)

  const handleExportCSV = () => {
    const header = "Date,Symbol,Strategy,Entry,Exit,Qty,P&L,P&L %\n"
    const rows = closedTrades
      .sort((a, b) => new Date(b.closed_at).getTime() - new Date(a.closed_at).getTime())
      .map((t) => {
        const strat = strategies.find((s) => s.id === t.strategy_id)?.name || ""
        return `${new Date(t.closed_at).toLocaleDateString("en-US")},${t.symbol},${strat},${t.entry_price.toFixed(2)},${t.exit_price.toFixed(2)},${t.quantity},${t.pnl.toFixed(2)},${t.pnl_percent.toFixed(1)}%`
      })
      .join("\n")
    const blob = new Blob([header + rows], { type: "text/csv" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `trade-history-${new Date().toISOString().split("T")[0]}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Wallet className="h-6 w-6" />Wallet
          </h1>
          <p className="text-muted-foreground text-sm">Manage positions, strategies, and cash</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportCSV} disabled={closedTrades.length === 0}>
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Export CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAdjustCashOpen(true)}>
            <DollarSign className="h-3.5 w-3.5 mr-1.5" />
            Adjust Cash
          </Button>
          <Button variant="outline" size="sm" onClick={() => setSetCashOpen(true)}>
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
            Set Cash
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-lg border border-destructive/50 bg-destructive/5 px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-destructive">
            <AlertCircle className="h-4 w-4" />
            {error}
          </div>
          <Button variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Retry
          </Button>
        </div>
      )}

      <BalanceOverview />
      <AllocationChart />
      <PositionTable />
      <StrategyTracker />

      <Dialog open={adjustCashOpen} onOpenChange={setAdjustCashOpen}>
        <DialogContent>
          <AdjustCashDialog currentCash={cash} onClose={() => { setAdjustCashOpen(false); signalWalletReload() }} />
        </DialogContent>
      </Dialog>

      <Dialog open={setCashOpen} onOpenChange={setSetCashOpen}>
        <DialogContent>
          <SetCashDialog currentCash={cash} onClose={() => { setSetCashOpen(false); signalWalletReload() }} />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function AdjustCashDialog({ currentCash, onClose }: { currentCash: number; onClose: () => void }) {
  const [amount, setAmount] = useState("")
  const [saving, setSaving] = useState(false)

  return (
    <>
      <DialogHeader>
        <DialogTitle>Adjust Cash Balance</DialogTitle>
        <DialogDescription>Add or remove cash from your wallet</DialogDescription>
      </DialogHeader>
      <div className="space-y-4 py-4">
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">Current Cash</span>
          <span className="font-medium">${currentCash.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium">Amount (positive to add, negative to remove)</label>
          <Input
            type="number"
            step="0.01"
            placeholder="e.g. 5000 or -1000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        {amount && !isNaN(parseFloat(amount)) && (
          <div className="flex justify-between text-sm border-t pt-2">
            <span className="text-muted-foreground">New Balance</span>
            <span className="font-bold">${(currentCash + parseFloat(amount)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={saving || !amount || parseFloat(amount) === 0} onClick={async () => {
          setSaving(true)
          try {
            const res = await fetch("/api/assets", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "adjustCash", delta: parseFloat(amount) }),
            })
            if (res.ok) {
              toast.success(`Cash adjusted by ${parseFloat(amount) >= 0 ? "+" : ""}$${parseFloat(amount).toFixed(2)}`)
              onClose()
            } else {
              toast.error("Failed to adjust cash")
            }
          } catch {
            toast.error("Failed to adjust cash")
          } finally {
            setSaving(false)
          }
        }}>Adjust</Button>
      </DialogFooter>
    </>
  )
}

function SetCashDialog({ currentCash, onClose }: { currentCash: number; onClose: () => void }) {
  const [amount, setAmount] = useState("0")
  const [saving, setSaving] = useState(false)

  return (
    <>
      <DialogHeader>
        <DialogTitle>Set Cash Balance</DialogTitle>
        <DialogDescription>Set your wallet cash to a specific amount</DialogDescription>
      </DialogHeader>
      <div className="space-y-4 py-4">
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">Current Cash</span>
          <span className="font-medium">${currentCash.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium">New Cash Amount</label>
          <Input
            type="number"
            step="0.01"
            min="0"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div className="flex justify-between text-sm border-t pt-2">
          <span className="text-muted-foreground">Change</span>
          <span className={`font-bold ${(parseFloat(amount) || 0) - currentCash >= 0 ? "text-green-600" : "text-red-600"}`}>
            {(parseFloat(amount) || 0) - currentCash >= 0 ? "+" : ""}${((parseFloat(amount) || 0) - currentCash).toFixed(2)}
          </span>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={saving || amount === ""} onClick={async () => {
          setSaving(true)
          const target = parseFloat(amount) || 0
          try {
            const res = await fetch("/api/assets", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "setCash", amount: target }),
            })
            if (res.ok) {
              toast.success(`Cash set to $${target.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
              onClose()
            } else {
              toast.error("Failed to set cash")
            }
          } catch {
            toast.error("Failed to set cash")
          } finally {
            setSaving(false)
          }
        }}>Set Cash</Button>
      </DialogFooter>
    </>
  )
}
