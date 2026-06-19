import { createFileRoute, Outlet } from "@tanstack/react-router"
import { useState, useEffect, useCallback, useSyncExternalStore, useMemo } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Plus, Moon, Sun } from "lucide-react"
import { UserButton, useAuth } from "@clerk/tanstack-start"
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/app-sidebar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { APIStatusIndicator } from "@/components/api-status-indicator"
import { StockSearchDropdown } from "@/components/stock-search-dropdown"
import { SymbolSelect } from "@/components/header/symbol-select"
import { PortfolioStatsHtmx } from "@/components/header/portfolio-stats-htmx"
import { NotificationPanel } from "@/components/notification-panel"
import { useQuotes } from "@/lib/queries/portfolio"
import { useWalletData, invalidatePortfolio, QuotesContext, StaleSymbolsContext } from "@/hooks/use-wallet-data"
import { useSmartAlerts } from "@/hooks/use-smart-alerts"
import { useAlertEngine } from "@/hooks/use-alert-engine"
import { AddPositionForm } from "@/components/wallet/add-position-form"
import * as tradeDialog from "@/lib/store/trade-dialog-store"
import * as themeStore from "@/lib/store/theme-store"
import { setCachedUserId } from "@/lib/auth-fetch"
import { queryKeys } from "@/lib/queries/keys"
import { fetchPortfolioAssets } from "@/lib/server/portfolio"
import { Toaster } from "sonner"

function useTheme() {
  return useSyncExternalStore(
    themeStore.subscribeTheme,
    themeStore.getTheme,
    () => "dark" as const
  )
}

function useTradeDialogOpen() {
  return useSyncExternalStore(tradeDialog.subscribe, tradeDialog.getSnapshot, tradeDialog.getServerSnapshot)
}

// Temporary: surfaces the exact crash stack (on-screen + logged server-side) so
// we can pinpoint the authed-render "Cannot convert undefined or null to object".
// Remove once the crash is fixed.
function DashboardError({ error }: { error?: Error }) {
  useEffect(() => {
    const stack = error?.stack || error?.message || String(error)
    fetch("/api/client-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: error?.message, stack, location: typeof location !== "undefined" ? location.pathname : "" }),
    }).catch(() => {})
  }, [error])
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-3xl space-y-4">
        <h2 className="text-xl md:text-2xl font-bold">Something went wrong</h2>
        <p className="text-muted-foreground text-sm">{error?.message || "An unexpected error occurred"}</p>
        <pre className="max-h-[60vh] overflow-auto rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap break-all">
          {error?.stack || JSON.stringify(error)}
        </pre>
        <button
          onClick={() => window.location.reload()}
          className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90"
        >
          Reload Page
        </button>
      </div>
    </div>
  )
}

export const Route = createFileRoute("/_dashboard")({
  loader: async () => {
    const { getQueryClient } = await import("@/lib/queries/client")
    const queryClient = getQueryClient()
    try {
      const data = await (fetchPortfolioAssets as any)()
      queryClient.setQueryData(queryKeys.portfolio.assets(), data)
      const symbols = (data?.positions || []).map((p: any) => p.symbol).sort()
      if (symbols.length > 0) {
        await queryClient.prefetchQuery({
          queryKey: queryKeys.quotes.bySymbols(symbols),
          queryFn: async () => {
            const res = await fetch(`/api/quotes?symbols=${symbols.join(",")}`)
            if (!res.ok) return {}
            return res.json()
          },
        })
      }
    } catch {}
  },
  errorComponent: ({ error }) => <DashboardError error={(error as Error) ?? undefined} />,
  component: DashboardLayout,
})

function DashboardLayout() {
  const { isSignedIn, isLoaded, userId } = useAuth()
  if (userId) setCachedUserId(userId)
  const queryClient = useQueryClient()
  const [searchQuery, setSearchQuery] = useState("")
  const [activeSymbol, setActiveSymbol] = useState("")
  const [unreadCount, setUnreadCount] = useState(0)
  const dialogOpen = useTradeDialogOpen()
  const theme = useTheme()
  const { strategies, cash, positions, loading: walletLoading, error: walletError } = useWalletData()
  const symbols = useMemo(() => positions.map((p) => p.symbol), [positions])
  useEffect(() => {
    if (!activeSymbol && symbols.length) setActiveSymbol(symbols[0])
  }, [activeSymbol, symbols])
  const quotesQuery = useQuotes(symbols)
  const freshQuoteKeys = Object.entries(quotesQuery.data || {}).filter(([k, q]) => !k.startsWith("_") && !(q as any)?._stale).map(([k]) => k)

  const livePrices = useMemo(() => {
    const result: Record<string, number> = {}
    const quotesData = quotesQuery.data
    if (quotesData) {
      for (const [sym, q] of Object.entries(quotesData)) {
        if (sym.startsWith("_")) continue
        if ((q as any)?.price != null) result[sym] = (q as any).price
      }
    }
    return result
  }, [quotesQuery.data])

  const hasAnyPrice = Object.keys(livePrices).length > 0
  const isDemo = (quotesQuery.isSuccess || quotesQuery.isError) && !quotesQuery.isFetching && symbols.length > 0 && !hasAnyPrice
  const isUpdating = quotesQuery.isFetching && quotesQuery.isSuccess
  const portfolioError = walletError || (quotesQuery.error?.message ?? null)
  const portfolioLoading = walletLoading || (symbols.length > 0 && !quotesQuery.isSuccess && !quotesQuery.isError)

  const quoteWarnings = useMemo(() => {
    const w = (quotesQuery.data as any)?._warnings
    return Array.isArray(w) ? w : []
  }, [quotesQuery.data])

  const staleSymbols = useMemo(() => {
    const fresh = new Set(freshQuoteKeys)
    return symbols.filter(s => !fresh.has(s))
  }, [symbols, freshQuoteKeys])

  const handleRetry = useCallback(() => {
    quotesQuery.refetch()
    invalidatePortfolio()
  }, [quotesQuery])

  useSmartAlerts()
  useAlertEngine()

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
    invalidatePortfolio()
  }

  useEffect(() => {
    if (isLoaded && !isSignedIn) {
      queryClient.clear()
      try {
        Object.keys(localStorage)
          .filter((k) => k.startsWith("alert-fired:") || k.startsWith("alert:"))
          .forEach((k) => localStorage.removeItem(k))
      } catch {}
      window.location.href = "/login"
    }
  }, [isLoaded, isSignedIn, queryClient])

  if (!isLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-muted border-t-primary" />
      </div>
    )
  }

  if (!isSignedIn) return null

  return (
    <QuotesContext.Provider value={livePrices}>
    <StaleSymbolsContext.Provider value={staleSymbols}>
    <SidebarProvider>
      <Toaster richColors position="top-right" />
      <AppSidebar />
      <div className="flex flex-1 flex-col">
        <header className="flex h-14 md:h-16 items-center gap-2 md:gap-4 border-b bg-background px-3 md:px-6">
          <SidebarTrigger />
          <div className="flex flex-1 items-center gap-2 md:gap-4">
            <div className="max-w-[200px] sm:max-w-xs md:max-w-md flex-1">
              <StockSearchDropdown value={searchQuery} onChange={setSearchQuery} />
            </div>
            <SymbolSelect
              symbols={symbols}
              value={activeSymbol}
              onChange={setActiveSymbol}
              className="hidden sm:flex w-[120px] shrink-0"
            />
            <PortfolioStatsHtmx className="hidden md:flex items-center shrink-0" />
            <div className="ml-auto flex items-center gap-1 md:gap-2">
              <Button variant="ghost" size="icon" onClick={() => themeStore.toggleTheme()}>
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              <div className="hidden md:block">
                <APIStatusIndicator isDemo={isDemo} isUpdating={isUpdating} error={portfolioError} loading={portfolioLoading} warnings={quoteWarnings} onRetry={handleRetry} />
              </div>
              <NotificationPanel unreadCount={unreadCount} onUnreadChange={setUnreadCount} />
              <UserButton afterSignOutUrl="/login" />
              <Button onClick={() => tradeDialog.openTradeDialog()} size="sm">
                <Plus className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">New Trade</span>
              </Button>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-auto scrollbar-none p-3 md:p-6">
          <Outlet />
        </main>
      </div>

      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!open) tradeDialog.closeTradeDialog() }}>
        <DialogContent>
          <AddPositionForm strategies={strategies} cash={cash ?? 0} onClose={handleDialogClose} />
        </DialogContent>
      </Dialog>
    </SidebarProvider>
    </StaleSymbolsContext.Provider>
    </QuotesContext.Provider>
  )
}
