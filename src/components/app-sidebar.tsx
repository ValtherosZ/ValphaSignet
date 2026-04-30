import { Link, useRouterState } from "@tanstack/react-router"
import {
  BarChart3,
  TrendingUp,
  PieChart,
  Activity,
  Wallet,
  Settings,
  Radar,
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

const navItems = [
  { title: "Dashboard", icon: BarChart3, to: "/" as const },
  { title: "Portfolio", icon: PieChart, to: "/" as const },
  { title: "Trading", icon: Activity, to: "/" as const },
  { title: "Wallet", icon: Wallet, to: "/wallet" as const },
  { title: "Monitor", icon: Radar, to: "/monitor" as const },
  { title: "Settings", icon: Settings, to: "/" as const },
]

export function AppSidebar() {
  const router = useRouterState()
  const pathname = router.location.pathname

  return (
    <Sidebar>
      <SidebarHeader>
        <div className="flex items-center gap-2 px-4 py-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <TrendingUp className="h-4 w-4" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-semibold">TradeHub</span>
            <span className="text-xs text-muted-foreground">Pro Trading</span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton asChild isActive={
                    (item.to === "/" && pathname === "/") ||
                    (item.to === "/wallet" && pathname === "/wallet") ||
                    (item.to === "/monitor" && pathname === "/monitor")
                  }>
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
              <p className="text-sm font-medium">John Trader</p>
              <p className="text-xs text-muted-foreground">Premium Account</p>
            </div>
          </div>
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}
