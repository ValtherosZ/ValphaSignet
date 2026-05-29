import { Badge } from "@/components/ui/badge"
import { AlertCircle, CheckCircle, Clock, AlertTriangle } from "lucide-react"

interface APIStatusIndicatorProps {
  isDemo: boolean
  error: string | null
  loading: boolean
  warnings?: string[]
}

export function APIStatusIndicator({ isDemo, error, loading, warnings }: APIStatusIndicatorProps) {
  if (loading) {
    return (
      <Badge variant="outline" className="gap-1">
        <Clock className="h-3 w-3" />
        Loading...
      </Badge>
    )
  }

  if (error && !isDemo) {
    return (
      <Badge variant="destructive" className="gap-1" title={error}>
        <AlertCircle className="h-3 w-3" />
        API Error
      </Badge>
    )
  }

  if (warnings && warnings.length > 0) {
    return (
      <Badge variant="secondary" className="gap-1 bg-yellow-500/20 text-yellow-600 dark:text-yellow-400" title={`Price unavailable: ${warnings.join(", ")}`}>
        <AlertTriangle className="h-3 w-3" />
        Partial Data
      </Badge>
    )
  }

  if (isDemo) {
    return (
      <Badge variant="secondary" className="gap-1">
        <AlertCircle className="h-3 w-3" />
        Demo Data
      </Badge>
    )
  }

  return (
    <Badge variant="default" className="gap-1">
      <CheckCircle className="h-3 w-3" />
      Live Data
    </Badge>
  )
}
