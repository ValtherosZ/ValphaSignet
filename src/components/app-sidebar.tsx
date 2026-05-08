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
import { useWalletData } from "@/hooks/use-wallet-data"
import { useLivePrices } from "@/hooks/use-live-price"
import { useUser } from "@clerk/tanstack-start"

const navItems = [
  { title: "Dashboard", icon: BarChart3, to: "/" as const, section: "main" },
  { title: "Wallet", icon: Wallet, to: "/wallet" as const, section: "main" },
  { title: "Analytics", icon: LineChart, to: "/analytics" as const, section: "main" },
  { title: "Trade History", icon: History, to: "/trade-history" as const, section: "main" },
  { title: "Calendar", icon: Calendar, to: "/calendar" as const, section: "tools" },
  { title: "Calculator", icon: Calculator, to: "/calculator" as const, section: "tools" },
  { title: "Alerts", icon: Bell, to: "/alerts" as const, section: "tools" },
  { title: "Notifications", icon: BellRing, to: "/notifications" as const, section: "tools" },
  { title: "Monitor", icon: Radar, to: "/monitor" as const, section: "system" },
  { title: "Settings", icon: Settings, to: "/settings" as const, section: "system" },
]

function SidebarPositions() {
  const { positions, loading } = useWalletData()
  const symbols = positions.map((p) => p.symbol)
  const livePrices = useLivePrices(symbols)

  if (loading || positions.length === 0) return null

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Positions ({positions.length})</SidebarGroupLabel>
      <SidebarGroupContent>
        <div className="space-y-1 px-2">
          {positions.map((pos) => {
            const price = livePrices[pos.symbol] ?? pos.average_cost
            const pnl = (price - pos.average_cost) * pos.quantity
            const pnlPct = ((price - pos.average_cost) / pos.average_cost) * 100
            return (
              <Link
                key={pos.id}
                to={`/stock/${pos.symbol}`}
                className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-accent transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-medium text-sm">{pos.symbol}</span>
                  <span className="text-xs text-muted-foreground">{pos.quantity}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span className={`text-xs font-medium ${pnl >= 0 ? "text-green-600" : "text-red-600"}`}>
                    {pnl >= 0 ? "+" : ""}{pnlPct.toFixed(1)}%
                  </span>
                  {pnl >= 0 ? (
                    <ArrowUpRight className="h-3 w-3 text-green-600" />
                  ) : (
                    <ArrowDownRight className="h-3 w-3 text-red-600" />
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

  return (
    <Sidebar>
      <SidebarHeader>
        <div className="flex items-center gap-2 px-4 py-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <TrendingUp className="h-4 w-4" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-semibold">ValphaSignet</span>
            <span className="text-xs text-muted-foreground">Pro Trading</span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.filter((i) => i.section === "main").map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild isActive={pathname === item.to || (item.to === "/" && pathname === "/")}>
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
    </Sidebar>
  )
}
