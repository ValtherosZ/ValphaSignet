import { useState, useEffect, useCallback } from "react"
import { Bell, Check } from "lucide-react"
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
  created_at: string
}

interface NotificationPanelProps {
  unreadCount: number
  onUnreadChange: (count: number) => void
}

const SEVERITY_COLORS: Record<string, string> = {
  danger: "border-l-red-500",
  warning: "border-l-yellow-500",
  info: "border-l-blue-500",
}

const TITLE_SEVERITY: Record<string, string> = {
  "Stop-Loss Warning": "danger",
  "Take-Profit Target": "info",
  "RSI Oversold": "warning",
  "RSI Overbought": "warning",
  "Concentration Risk": "warning",
}

export function NotificationPanel({ unreadCount, onUnreadChange }: NotificationPanelProps) {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [open, setOpen] = useState(false)

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications")
      if (res.ok) {
        const data = await res.json()
        setNotifications(data.slice(0, 15))
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (open) loadNotifications()
  }, [open, loadNotifications])

  const markRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))
    onUnreadChange(Math.max(0, unreadCount - 1))
    await fetch("/api/notifications", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    })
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

  const getSeverity = (title: string) => {
    for (const [key, val] of Object.entries(TITLE_SEVERITY)) {
      if (title.includes(key)) return val
    }
    return "info"
  }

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
      <PopoverContent className="w-80 p-0" align="end">
        <div className="flex items-center justify-between px-3 py-2">
          <span className="text-sm font-medium">Notifications</span>
          {unreadCount > 0 && (
            <button onClick={markAllRead} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
              <Check className="h-3 w-3" />
              Mark all read
            </button>
          )}
        </div>
        <Separator />
        {notifications.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground">All caught up</div>
        ) : (
          <div className="max-h-[320px] overflow-y-auto">
            {notifications.map((n) => {
              const severity = getSeverity(n.title)
              const borderClass = SEVERITY_COLORS[severity] || "border-l-blue-500"
              return (
                <button
                  key={n.id}
                  onClick={() => { if (!n.is_read) markRead(n.id) }}
                  className={`w-full text-left px-3 py-2.5 border-b last:border-b-0 border-l-2 ${borderClass} hover:bg-accent/50 transition-colors ${n.is_read ? "opacity-60" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium leading-tight">{n.title}</span>
                    <span className="text-[10px] text-muted-foreground shrink-0 ml-2">{timeAgo(n.created_at)}</span>
                  </div>
                  {n.message && n.message !== n.title && (
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.message}</p>
                  )}
                  {!n.is_read && <span className="inline-block h-1.5 w-1.5 rounded-full bg-blue-500 mt-1" />}
                </button>
              )
            })}
          </div>
        )}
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
