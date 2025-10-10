"use client"

import { useState } from "react"
import {
  BarChart3,
  TrendingUp,
  DollarSign,
  PieChart,
  Activity,
  Wallet,
  Settings,
  Bell,
  Search,
  Plus,
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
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
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { TradingViewWidget } from "@/components/trading-view-widget"
import { MarketOverview } from "@/components/market-overview"

// Add these imports at the top
import { usePortfolioData } from "@/hooks/use-market-data"
import { RealTimeTicker } from "@/components/real-time-ticker"
import { Skeleton } from "@/components/ui/skeleton"
import { APIStatusIndicator } from "@/components/api-status-indicator"

const navigation = [
  {
    title: "Dashboard",
    icon: BarChart3,
    isActive: true,
  },
  {
    title: "Portfolio",
    icon: PieChart,
  },
  {
    title: "Trading",
    icon: Activity,
  },
  {
    title: "Wallet",
    icon: Wallet,
  },
  {
    title: "Settings",
    icon: Settings,
  },
]

// Replace the portfolioData and recentTrades constants with this:
const tickerSymbols = ["AAPL", "GOOGL", "MSFT", "TSLA", "NVDA", "AMD", "INTC"]

const recentTrades = [
  {
    symbol: "NVDA",
    type: "BUY",
    shares: 10,
    price: 875.28,
    time: "10:30 AM",
    status: "Completed",
  },
  {
    symbol: "AMD",
    type: "SELL",
    shares: 25,
    price: 142.67,
    time: "09:45 AM",
    status: "Completed",
  },
  {
    symbol: "INTC",
    type: "BUY",
    shares: 50,
    price: 43.21,
    time: "09:15 AM",
    status: "Pending",
  },
]

function AppSidebar() {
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
              {navigation.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton isActive={item.isActive}>
                    <item.icon className="h-4 w-4" />
                    <span>{item.title}</span>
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

export function TradingDashboard() {
  const [searchQuery, setSearchQuery] = useState("")

  // In the TradingDashboard component, add this after the useState:
  const {
    holdings,
    totalValue,
    totalChange,
    totalChangePercent,
    loading: portfolioLoading,
    isDemo,
    error: portfolioError,
  } = usePortfolioData()

  return (
    <SidebarProvider>
      <AppSidebar />
      <div className="flex flex-1 flex-col">
        {/* Header */}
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
              <Button variant="outline" size="icon">
                <Bell className="h-4 w-4" />
              </Button>
              <Button>
                <Plus className="h-4 w-4 mr-2" />
                New Trade
              </Button>
            </div>
          </div>
        </header>

        {/* Add the ticker after the header and before the main content: */}
        <RealTimeTicker symbols={tickerSymbols} />

        {/* Main Content */}
        <main className="flex-1 overflow-auto p-6">
          <div className="space-y-6">
            {/* Portfolio Overview Cards */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Portfolio</CardTitle>
                  <DollarSign className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  {portfolioLoading ? (
                    <Skeleton className="h-8 w-32" />
                  ) : (
                    <div className="text-2xl font-bold">${totalValue.toLocaleString()}</div>
                  )}
                  <p className="text-xs text-muted-foreground">
                    <span className={`flex items-center ${totalChange >= 0 ? "text-green-600" : "text-red-600"}`}>
                      {totalChange >= 0 ? (
                        <ArrowUpRight className="h-3 w-3 mr-1" />
                      ) : (
                        <ArrowDownRight className="h-3 w-3 mr-1" />
                      )}
                      {totalChangePercent >= 0 ? "+" : ""}
                      {totalChangePercent.toFixed(2)}% today
                    </span>
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Day's Gain/Loss</CardTitle>
                  <TrendingUp className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  {portfolioLoading ? (
                    <Skeleton className="h-8 w-24" />
                  ) : (
                    <div className={`text-2xl font-bold ${totalChange >= 0 ? "text-green-600" : "text-red-600"}`}>
                      {totalChange >= 0 ? "+" : ""}${totalChange.toFixed(2)}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">
                    <span className={totalChange >= 0 ? "text-green-600" : "text-red-600"}>
                      {totalChangePercent >= 0 ? "+" : ""}
                      {totalChangePercent.toFixed(2)}%
                    </span>
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Buying Power</CardTitle>
                  <Wallet className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">$12,450.00</div>
                  <p className="text-xs text-muted-foreground">Available to trade</p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Active Positions</CardTitle>
                  <Activity className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{holdings.length}</div>
                  <p className="text-xs text-muted-foreground">
                    {holdings.filter((h) => h.change > 0).length} profitable positions
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Charts and Market Data */}
            <div className="grid gap-6 lg:grid-cols-3">
              {/* TradingView Chart */}
              <div className="lg:col-span-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Market Chart</CardTitle>
                    <CardDescription>Real-time market data powered by TradingView</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <TradingViewWidget />
                  </CardContent>
                </Card>
              </div>

              {/* Market Overview */}
              <div>
                <MarketOverview />
              </div>
            </div>

            {/* Portfolio Holdings and Recent Trades */}
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Portfolio Holdings */}
              <Card>
                <CardHeader>
                  <CardTitle>Portfolio Holdings</CardTitle>
                  <CardDescription>Your current stock positions</CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Symbol</TableHead>
                        <TableHead>Shares</TableHead>
                        <TableHead>Price</TableHead>
                        <TableHead>Change</TableHead>
                        <TableHead className="text-right">Value</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {portfolioLoading
                        ? Array.from({ length: 4 }).map((_, i) => (
                            <TableRow key={i}>
                              <TableCell>
                                <Skeleton className="h-4 w-20" />
                              </TableCell>
                              <TableCell>
                                <Skeleton className="h-4 w-12" />
                              </TableCell>
                              <TableCell>
                                <Skeleton className="h-4 w-16" />
                              </TableCell>
                              <TableCell>
                                <Skeleton className="h-4 w-20" />
                              </TableCell>
                              <TableCell>
                                <Skeleton className="h-4 w-24" />
                              </TableCell>
                            </TableRow>
                          ))
                        : holdings.map((stock) => (
                            <TableRow key={stock.symbol}>
                              <TableCell>
                                <div>
                                  <div className="font-medium">{stock.symbol}</div>
                                  <div className="text-sm text-muted-foreground">{stock.name}</div>
                                </div>
                              </TableCell>
                              <TableCell>{stock.shares}</TableCell>
                              <TableCell>${stock.price.toFixed(2)}</TableCell>
                              <TableCell>
                                <div
                                  className={`flex items-center ${stock.change >= 0 ? "text-green-600" : "text-red-600"}`}
                                >
                                  {stock.change >= 0 ? (
                                    <ArrowUpRight className="h-3 w-3 mr-1" />
                                  ) : (
                                    <ArrowDownRight className="h-3 w-3 mr-1" />
                                  )}
                                  ${Math.abs(stock.change).toFixed(2)} ({stock.changePercent.toFixed(2)}%)
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-medium">${stock.value.toLocaleString()}</TableCell>
                            </TableRow>
                          ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              {/* Recent Trades */}
              <Card>
                <CardHeader>
                  <CardTitle>Recent Trades</CardTitle>
                  <CardDescription>Your latest trading activity</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {recentTrades.map((trade, index) => (
                      <div key={index} className="flex items-center justify-between p-3 border rounded-lg">
                        <div className="flex items-center gap-3">
                          <Badge variant={trade.type === "BUY" ? "default" : "secondary"}>{trade.type}</Badge>
                          <div>
                            <div className="font-medium">{trade.symbol}</div>
                            <div className="text-sm text-muted-foreground">
                              {trade.shares} shares @ ${trade.price}
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-medium">{trade.time}</div>
                          <Badge variant={trade.status === "Completed" ? "default" : "outline"}>{trade.status}</Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </main>
      </div>
    </SidebarProvider>
  )
}
