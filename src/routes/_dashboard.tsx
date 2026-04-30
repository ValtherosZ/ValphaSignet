import { createFileRoute, Outlet } from "@tanstack/react-router"
import { useState, useEffect, useCallback } from "react"
import { Bell, Plus, Search } from "lucide-react"
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/app-sidebar"
import { RealTimeTicker } from "@/components/real-time-ticker"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { APIStatusIndicator } from "@/components/api-status-indicator"
import { usePortfolioData } from "@/hooks/use-market-data"
import { Toaster, toast } from "sonner"

export const Route = createFileRoute("/_dashboard")({
  component: DashboardLayout,
})

const tickerSymbols = ["AAPL", "GOOGL", "MSFT", "TSLA", "NVDA", "AMD", "INTC"]

function DashboardLayout() {
  const [searchQuery, setSearchQuery] = useState("")
  const [unreadCount, setUnreadCount] = useState(0)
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
              <Button>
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
    </SidebarProvider>
  )
}
