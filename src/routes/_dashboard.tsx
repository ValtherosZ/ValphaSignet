import { createFileRoute, Outlet } from "@tanstack/react-router"
import { useState, useEffect, useCallback, useSyncExternalStore } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { Plus, Moon, Sun } from "lucide-react"
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/app-sidebar"
import { RealTimeTicker } from "@/components/real-time-ticker"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { APIStatusIndicator } from "@/components/api-status-indicator"
import { StockSearchDropdown } from "@/components/stock-search-dropdown"
import { NotificationPanel } from "@/components/notification-panel"
import { usePortfolioData } from "@/hooks/use-market-data"
import { useWalletData, signalWalletReload } from "@/hooks/use-wallet-data"
import { useSmartAlerts } from "@/hooks/use-smart-alerts"
import { AddPositionForm } from "@/components/wallet/add-position-form"
import * as tradeDialog from "@/lib/store/trade-dialog-store"
import * as themeStore from "@/lib/store/theme-store"
import { Toaster, toast } from "sonner"

function useTheme() {
  return useSyncExternalStore(
    themeStore.subscribeTheme,
    themeStore.getTheme,
    () => "dark" as const
  )
}

export const Route = createFileRoute("/_dashboard")({
  component: DashboardLayout,
})

const tickerSymbols = ["AAPL", "GOOGL", "MSFT", "TSLA", "NVDA", "AMD", "INTC"]

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

function useTradeDialogOpen() {
  return useSyncExternalStore(tradeDialog.subscribe, tradeDialog.getSnapshot, tradeDialog.getServerSnapshot)
}

function DashboardLayout() {
  const [searchQuery, setSearchQuery] = useState("")
  const [unreadCount, setUnreadCount] = useState(0)
  const dialogOpen = useTradeDialogOpen()
  const theme = useTheme()
  const { strategies } = useWalletData()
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

  const handleDialogClose = () => {
    tradeDialog.closeTradeDialog()
    signalWalletReload()
  }

  return (
    <QueryClientProvider client={queryClient}>
    <SidebarProvider>
      <Toaster richColors position="top-right" />
      <AppSidebar />
      <div className="flex flex-1 flex-col">
        <header className="flex h-16 items-center gap-4 border-b bg-background px-6">
          <SidebarTrigger />
          <div className="flex flex-1 items-center gap-4">
            <StockSearchDropdown value={searchQuery} onChange={setSearchQuery} />
            <div className="ml-auto flex items-center gap-2">
              <Button variant="ghost" size="icon" onClick={() => themeStore.toggleTheme()}>
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              {!portfolioLoading && <APIStatusIndicator isDemo={isDemo} error={portfolioError} loading={portfolioLoading} />}
              <NotificationPanel unreadCount={unreadCount} onUnreadChange={setUnreadCount} />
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
    </QueryClientProvider>
  )
}
