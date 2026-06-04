import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Bell, Check, TrendingUp, AlertTriangle, AlertCircle, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { queryKeys } from "@/lib/queries/keys"

interface Notification {
  id: string
  symbol: string
  title: string
  message: string
  is_read: boolean
  type: string
  severity: string
  action_url: string | null
  created_at: string
}

const SEVERITY_STYLES: Record<string, { border: string; icon: typeof AlertCircle; iconColor: string }> = {
  danger: { border: "border-l-red-500", icon: AlertCircle, iconColor: "text-red-500" },
  warning: { border: "border-l-yellow-500", icon: AlertTriangle, iconColor: "text-yellow-500" },
  info: { border: "border-l-blue-500", icon: TrendingUp, iconColor: "text-blue-500" },
}

const TYPE_FILTERS = [
  { key: "all", label: "All" },
  { key: "price_alert", label: "Price Alerts" },
  { key: "smart_alert", label: "Smart Alerts" },
]

const SEVERITY_FILTERS = [
  { key: "all", label: "All" },
  { key: "danger", label: "Critical" },
  { key: "warning", label: "Warning" },
  { key: "info", label: "Info" },
]

export const Route = createFileRoute("/_dashboard/notifications")({
  component: NotificationsPage,
})

function NotificationsPage() {
  const queryClient = useQueryClient()
  const { data: notifications = [], isLoading: loading } = useQuery({
    queryKey: queryKeys.notifications.allItems(),
    queryFn: async () => {
      const res = await fetch("/api/notifications")
      if (!res.ok) return []
      return res.json()
    },
    staleTime: 30_000,
  })
  const [typeFilter, setTypeFilter] = useState("all")
  const [severityFilter, setSeverityFilter] = useState("all")
  const [searchSymbol, setSearchSymbol] = useState("")
  const navigate = useNavigate()

  const markRead = async (id: string) => {
    queryClient.setQueryData(queryKeys.notifications.allItems(), (old: any[] | undefined) =>
      (old || []).map((n) => (n.id === id ? { ...n, is_read: true } : n))
    )
    await fetch("/api/notifications", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    })
  }

  const markAllRead = async () => {
    queryClient.setQueryData(queryKeys.notifications.allItems(), (old: any[] | undefined) =>
      (old || []).map((n) => ({ ...n, is_read: true }))
    )
    await fetch("/api/notifications", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    })
    toast.success("All notifications marked as read")
  }

  const handleClick = (n: Notification) => {
    markRead(n.id)
    if (n.action_url && n.action_url.startsWith("/")) {
      navigate({ to: n.action_url })
    }
  }

  const filtered = notifications.filter((n) => {
    if (typeFilter !== "all" && n.type !== typeFilter) return false
    if (severityFilter !== "all" && n.severity !== severityFilter) return false
    if (searchSymbol && !n.symbol.toUpperCase().includes(searchSymbol.toUpperCase())) return false
    return true
  })

  const unreadCount = notifications.filter((n) => !n.is_read).length

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl md:text-2xl font-bold flex items-center gap-2">
            <Bell className="h-6 w-6" />Notifications
          </h1>
          <p className="text-muted-foreground text-sm">
            {unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}
          </p>
        </div>
        {unreadCount > 0 && (
          <Button variant="outline" size="sm" onClick={markAllRead}>
            <Check className="h-3.5 w-3.5 mr-1.5" />
            Mark all read
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1">
          {TYPE_FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setTypeFilter(f.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                typeFilter === f.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent border"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          {SEVERITY_FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setSeverityFilter(f.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                severityFilter === f.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent border"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <Input
          placeholder="Search symbol..."
          value={searchSymbol}
          onChange={(e) => setSearchSymbol(e.target.value)}
          className="w-40 h-8 text-xs"
        />
      </div>

      {loading ? (
        <div className="text-center py-12 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
          Loading notifications...
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12 text-muted-foreground">
            <Bell className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No notifications found.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-2">
          {filtered.map((n) => {
            const severity = SEVERITY_STYLES[n.severity] || SEVERITY_STYLES.info
            const SeverityIcon = severity.icon
            return (
              <Card
                key={n.id}
                className={`cursor-pointer hover:bg-accent/30 transition-colors border-l-4 ${severity.border} ${n.is_read ? "opacity-60" : ""}`}
                onClick={() => handleClick(n)}
              >
                <CardContent className="py-3 px-4">
                  <div className="flex items-start gap-3">
                    <SeverityIcon className={`h-5 w-5 mt-0.5 shrink-0 ${severity.iconColor}`} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Badge variant="outline" className="text-xs shrink-0">{n.symbol}</Badge>
                          <span className="text-sm font-medium truncate">{n.title}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Badge variant="secondary" className="text-[10px]">{n.type === "price_alert" ? "Price" : n.type === "smart_alert" ? "Smart" : n.type}</Badge>
                          {!n.is_read && <span className="h-2 w-2 rounded-full bg-blue-500" />}
                          <span className="text-xs text-muted-foreground">{timeAgo(n.created_at)}</span>
                        </div>
                      </div>
                      {n.message && n.message !== n.title && (
                        <p className="text-xs text-muted-foreground mt-1">{n.message}</p>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

function timeAgo(dateStr: string): string {
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000)
  if (seconds < 60) return "just now"
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
  const days = Math.floor(seconds / 86400)
  if (days === 1) return "yesterday"
  return `${days}d ago`
}
