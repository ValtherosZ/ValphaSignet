import { AlertCircle, TrendingUp, AlertTriangle } from "lucide-react"

export interface Notification {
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

export const SEVERITY_STYLES: Record<string, { icon: typeof AlertCircle; iconColor: string; bgColor: string }> = {
  danger: { icon: AlertCircle, iconColor: "text-muted-foreground", bgColor: "bg-muted-foreground/5" },
  warning: { icon: AlertTriangle, iconColor: "text-yellow-500", bgColor: "bg-yellow-500/5" },
  info: { icon: TrendingUp, iconColor: "text-blue-500", bgColor: "bg-blue-500/5" },
}
