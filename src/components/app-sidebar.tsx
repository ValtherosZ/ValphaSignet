import { Link, useRouterState } from "@tanstack/react-router"
import {
  BarChart3,
  TrendingUp,
  Wallet,
  Settings,
  Radar,
  Calculator,
  Star,
  Bell,
  BookOpen,
  LineChart,
  Calendar,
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

const navItems = [
  { title: "Dashboard", icon: BarChart3, to: "/" as const, section: "main" },
  { title: "Wallet", icon: Wallet, to: "/wallet" as const, section: "main" },
  { title: "Analytics", icon: LineChart, to: "/analytics" as const, section: "main" },
  { title: "Watchlist", icon: Star, to: "/watchlist" as const, section: "tools" },
  { title: "Calendar", icon: Calendar, to: "/calendar" as const, section: "tools" },
  { title: "Calculator", icon: Calculator, to: "/calculator" as const, section: "tools" },
  { title: "Alerts", icon: Bell, to: "/alerts" as const, section: "tools" },
  { title: "Journal", icon: BookOpen, to: "/journal" as const, section: "tools" },
  { title: "Monitor", icon: Radar, to: "/monitor" as const, section: "system" },
  { title: "Settings", icon: Settings, to: "/" as const, section: "system" },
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
              <p className="text-sm font-medium">John Trader</p>
              <p className="text-xs text-muted-foreground">Premium Account</p>
            </div>
          </div>
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}
