import { createFileRoute, Outlet } from "@tanstack/react-router"
import { useState, useEffect, useCallback, useSyncExternalStore } from "react"
import { Bell, Plus, Search } from "lucide-react"
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/app-sidebar"
import { RealTimeTicker } from "@/components/real-time-ticker"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { APIStatusIndicator } from "@/components/api-status-indicator"
import { usePortfolioData } from "@/hooks/use-market-data"
import { useWalletData } from "@/hooks/use-wallet-data"
import * as tradeDialog from "@/lib/store/trade-dialog-store"
import { Toaster, toast } from "sonner"

export const Route = createFileRoute("/_dashboard")({
  component: DashboardLayout,
})

const tickerSymbols = ["AAPL", "GOOGL", "MSFT", "TSLA", "NVDA", "AMD", "INTC"]

function useTradeDialogOpen() {
  return useSyncExternalStore(tradeDialog.subscribe, tradeDialog.getSnapshot, tradeDialog.getServerSnapshot)
}

function DashboardLayout() {
  const [searchQuery, setSearchQuery] = useState("")
  const [unreadCount, setUnreadCount] = useState(0)
  const dialogOpen = useTradeDialogOpen()
  const { strategies, reload } = useWalletData()
  const {
    isDemo,
    error: portfolioError,
    loading: portfolioLoading,
  } = usePortfolioData()

  const loadUnread = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications?unread=true")
      if (res.ok) {
        const data = await res.json()
        setUnreadCount(data.length)
      }
    } catch {}
  }, [])

  useEffect(() => {
    loadUnread()
    const interval = setInterval(loadUnread, 30000)
    return () => clearInterval(interval)
  }, [loadUnread])

  const markAllRead = async () => {
    await fetch("/api/notifications", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    })
    setUnreadCount(0)
    toast("All notifications marked as read")
  }

  const handleDialogClose = () => {
    tradeDialog.closeTradeDialog()
    reload()
  }

  return (
    <SidebarProvider>
      <Toaster richColors position="top-right" />
      <AppSidebar />
      <div className="flex flex-1 flex-col">
        <header className="flex h-16 items-center gap-4 border-b bg-background px-6">
          <SidebarTrigger />
          <div className="flex flex-1 items-center gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search stocks, crypto, forex..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="ml-auto flex items-center gap-2">
              <APIStatusIndicator isDemo={isDemo} error={portfolioError} loading={portfolioLoading} />
              <Button variant="outline" size="icon" className="relative" onClick={markAllRead}>
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <Badge className="absolute -top-1 -right-1 h-5 w-5 rounded-full p-0 flex items-center justify-center text-[10px]">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </Badge>
                )}
              </Button>
              <Button onClick={() => tradeDialog.openTradeDialog()}>
                <Plus className="h-4 w-4 mr-2" />
                New Trade
              </Button>
            </div>
          </div>
        </header>

        <RealTimeTicker symbols={tickerSymbols} />

        <main className="flex-1 overflow-auto p-6">
          <Outlet />
        </main>
      </div>

      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!open) tradeDialog.closeTradeDialog() }}>
        <AddPositionDialog strategies={strategies} onClose={handleDialogClose} />
      </Dialog>
    </SidebarProvider>
  )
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
    <DialogContent>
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
    </DialogContent>
  )
}
