import { createFileRoute, Outlet } from "@tanstack/react-router"
import { useState, useEffect, useCallback, useSyncExternalStore } from "react"
import { Bell, Plus } from "lucide-react"
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/app-sidebar"
import { RealTimeTicker } from "@/components/real-time-ticker"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { APIStatusIndicator } from "@/components/api-status-indicator"
import { StockSearchDropdown } from "@/components/stock-search-dropdown"
import { usePortfolioData } from "@/hooks/use-market-data"
import { useWalletData } from "@/hooks/use-wallet-data"
import { useSmartAlerts } from "@/hooks/use-smart-alerts"
import { AddPositionForm } from "@/components/wallet/add-position-form"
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

  useSmartAlerts()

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
            <StockSearchDropdown value={searchQuery} onChange={setSearchQuery} />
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
        <DialogContent>
          <AddPositionForm strategies={strategies} onClose={handleDialogClose} />
        </DialogContent>
      </Dialog>
    </SidebarProvider>
  )
}
