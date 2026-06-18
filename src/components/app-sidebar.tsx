import { useEffect, useState } from "react"
import { Link, useRouterState } from "@tanstack/react-router"
import {
  BarChart3,
  TrendingUp,
  Wallet,
  Settings,
  Radar,
  Calculator,
  Bell,
  BellRing,
  LineChart,
  Calendar,
  ArrowUpRight,
  ArrowDownRight,
  Landmark,
  History,
  Search,
} from "lucide-react"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { useWalletData, useLivePricesFromContext, useStaleSymbols } from "@/hooks/use-wallet-data"
import { useUser } from "@clerk/tanstack-start"
import { StockSearchPalette } from "@/components/search/stock-search-palette"

const navItems = [
  { title: "Dashboard", icon: BarChart3, to: "/dashboard" as const, section: "main" },
  { title: "Wallet", icon: Wallet, to: "/wallet" as const, section: "main" },
  { title: "Analytics", icon: LineChart, to: "/analytics" as const, section: "main" },
  { title: "Trade History", icon: History, to: "/trade-history" as const, section: "main" },
  { title: "Calendar", icon: Calendar, to: "/calendar" as const, section: "tools" },
  { title: "Calculator", icon: Calculator, to: "/calculator" as const, section: "tools" },
  { title: "Notifications", icon: BellRing, to: "/notifications" as const, section: "tools" },
  { title: "Settings", icon: Settings, to: "/settings" as const, section: "system" },
]

function SidebarPositions() {
  const { positions, loading } = useWalletData()
  const livePrices = useLivePricesFromContext()
  const staleSymbols = useStaleSymbols()

  if (loading || positions.length === 0) return null

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Positions ({positions.length})</SidebarGroupLabel>
      <SidebarGroupContent>
        <div className="space-y-1 px-2">
          {positions.map((pos) => {
            const isStale = staleSymbols.includes(pos.symbol)
            const price = livePrices[pos.symbol] ?? pos.average_cost
            const pnl = (price - pos.average_cost) * pos.quantity
            const pnlPct = pos.average_cost > 0 ? ((price - pos.average_cost) / pos.average_cost) * 100 : 0
            return (
              <Link
                key={pos.id}
                to="/stock/$symbol"
                params={{ symbol: pos.symbol }}
                className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-accent transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-medium text-xs sm:text-sm">{pos.symbol}</span>
                  <span className="text-[10px] sm:text-xs text-muted-foreground">{pos.quantity}</span>
                  {isStale && (
                    <span className="text-[10px] bg-orange-500/20 text-orange-600 dark:text-orange-400 px-1 rounded font-medium">
                      STALE
                    </span>
                  )}
                </div>
                <div className={`flex items-center gap-1 shrink-0 ${isStale ? "opacity-60" : ""}`}>
                  <span className={`text-[10px] sm:text-xs font-medium ${pnl >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
                    {pnl >= 0 ? "+" : ""}{pnlPct.toFixed(1)}%
                  </span>
                  {pnl >= 0 ? (
                    <ArrowUpRight className="h-3 w-3 text-green-600" />
                  ) : (
                    <ArrowDownRight className="h-3 w-3 text-muted-foreground" />
                  )}
                </div>
              </Link>
            )
          })}
        </div>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

export function AppSidebar() {
  const router = useRouterState()
  const pathname = router.location.pathname
  const { user } = useUser()
  const [searchOpen, setSearchOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setSearchOpen((v) => !v)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/notifications?unread=true")
        if (res.ok) setUnreadCount(((await res.json()) as unknown[]).length)
      } catch {}
    }
    load()
    const id = window.setInterval(load, 30000)
    return () => window.clearInterval(id)
  }, [])

  return (
    <Sidebar>
      <SidebarHeader>
        <div className="flex items-center gap-2 px-4 py-2">
          <img src="/logo.png" alt="ValphaSignet" className="h-8 w-8 rounded-lg object-cover" />
          <div className="flex flex-col">
            <span className="text-sm font-semibold">ValphaSignet</span>
            <span className="text-xs text-muted-foreground">Pro Trading</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="mx-3 mb-2 flex w-[calc(100%-1.5rem)] items-center gap-2 rounded-md border border-input bg-input/30 px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-input/50"
        >
          <Search className="h-4 w-4" />
          <span className="flex-1 text-left">Search stocks…</span>
          <kbd className="rounded border bg-background px-1.5 py-0.5 text-[10px] font-medium">⌘K</kbd>
        </button>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.filter((i) => i.section === "main").map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild isActive={pathname === item.to}>
                    <Link to={item.to}>
                      <item.icon className="h-4 w-4" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarPositions />
        <SidebarGroup>
          <SidebarGroupLabel>Tools</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.filter((i) => i.section === "tools").map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild isActive={pathname === item.to}>
                    <Link to={item.to}>
                      <item.icon className="h-4 w-4" />
                      <span>{item.title}</span>
                      {item.title === "Notifications" && unreadCount > 0 && (
                        <span className="ml-auto h-2 w-2 rounded-full bg-violet-500" />
                      )}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>System</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.filter((i) => i.section === "system").map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild isActive={item.to !== "/" && pathname === item.to}>
                    <Link to={item.to}>
                      <item.icon className="h-4 w-4" />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <div className="p-4">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded-full bg-gradient-to-r from-blue-500 to-purple-600" />
            <div className="flex-1">
              <p className="text-sm font-medium">{user?.fullName || user?.username || "Trader"}</p>
              <p className="text-xs text-muted-foreground">{user?.emailAddresses?.[0]?.emailAddress || user?.phoneNumbers?.[0]?.phoneNumber || ""}</p>
            </div>
          </div>
        </div>
      </SidebarFooter>
      <StockSearchPalette open={searchOpen} onOpenChange={setSearchOpen} />
    </Sidebar>
  )
}
