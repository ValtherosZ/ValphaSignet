import { useState, useEffect, useCallback } from "react"
import { useNavigate } from "@tanstack/react-router"
import { Bell, Check, TrendingUp, AlertTriangle, AlertCircle, ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"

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

interface NotificationPanelProps {
  unreadCount: number
  onUnreadChange: (count: number) => void
}

const SEVERITY_STYLES: Record<string, { border: string; icon: typeof AlertCircle; iconColor: string }> = {
  danger: { border: "border-l-red-500", icon: AlertCircle, iconColor: "text-red-500" },
  warning: { border: "border-l-yellow-500", icon: AlertTriangle, iconColor: "text-yellow-500" },
  info: { border: "border-l-blue-500", icon: TrendingUp, iconColor: "text-blue-500" },
}

const TYPE_TABS = [
  { key: "all", label: "All" },
  { key: "price_alert", label: "Alerts" },
  { key: "smart_alert", label: "Smart" },
]

function safeNavigate(navigate: ReturnType<typeof useNavigate>, url: string | null) {
  if (!url || !url.startsWith("/")) return
  navigate({ to: url })
}

export function NotificationPanel({ unreadCount, onUnreadChange }: NotificationPanelProps) {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState("all")
  const navigate = useNavigate()

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications")
      if (res.ok) {
        const data = await res.json()
        setNotifications(data.slice(0, 30))
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (open) loadNotifications()
  }, [open, loadNotifications])

  const markRead = async (n: Notification) => {
    if (n.is_read) return
    setNotifications((prev) => prev.map((item) => (item.id === n.id ? { ...item, is_read: true } : item)))
    onUnreadChange(Math.max(0, unreadCount - 1))
    try {
      await fetch("/api/notifications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: n.id }),
      })
    } catch {
      setNotifications((prev) => prev.map((item) => (item.id === n.id ? { ...item, is_read: false } : item)))
      onUnreadChange(unreadCount)
    }
  }

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
    onUnreadChange(0)
    await fetch("/api/notifications", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    })
  }

  const handleClick = (n: Notification) => {
    markRead(n)
    if (n.action_url) {
      setOpen(false)
      safeNavigate(navigate, n.action_url)
    }
  }

  const filtered = tab === "all" ? notifications : notifications.filter((n) => n.type === tab)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" className="relative">
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <Badge className="absolute -top-1 -right-1 h-5 w-5 rounded-full p-0 flex items-center justify-center text-[10px]">
              {unreadCount > 9 ? "9+" : unreadCount}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-96 p-0" align="end">
        <div className="flex items-center justify-between px-3 py-2">
          <span className="text-sm font-medium">Notifications</span>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button onClick={markAllRead} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
                <Check className="h-3 w-3" />
                Mark all read
              </button>
            )}
          </div>
        </div>
        <div className="flex gap-1 px-3 pb-2">
          {TYPE_TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                tab === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <Separator />
        {filtered.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground">All caught up</div>
        ) : (
          <div className="max-h-[360px] overflow-y-auto">
            {filtered.map((n) => {
              const severity = SEVERITY_STYLES[n.severity] || SEVERITY_STYLES.info
              const SeverityIcon = severity.icon
              return (
                <button
                  key={n.id}
                  onClick={() => handleClick(n)}
                  className={`w-full text-left px-3 py-2.5 border-b last:border-b-0 border-l-2 ${severity.border} hover:bg-accent/50 transition-colors ${n.is_read ? "opacity-60" : ""}`}
                >
                  <div className="flex items-start gap-2">
                    <SeverityIcon className={`h-4 w-4 mt-0.5 shrink-0 ${severity.iconColor}`} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0">{n.symbol}</Badge>
                          <span className="text-xs font-medium truncate">{n.title}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {!n.is_read && <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />}
                          <span className="text-[10px] text-muted-foreground">{timeAgo(n.created_at)}</span>
                        </div>
                      </div>
                      {n.message && n.message !== n.title && (
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.message}</p>
                      )}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
        <Separator />
        <div className="px-3 py-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full text-xs text-muted-foreground"
            onClick={() => { setOpen(false); safeNavigate(navigate, "/notifications") }}
          >
            <ExternalLink className="h-3 w-3 mr-1.5" />
            View all notifications
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

function timeAgo(dateStr: string): string {
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000)
  if (seconds < 60) return "now"
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`
  return `${Math.floor(seconds / 86400)}d`
}
