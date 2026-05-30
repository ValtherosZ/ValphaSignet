import { Badge } from "@/components/ui/badge"
import { AlertCircle, CheckCircle, AlertTriangle, RefreshCw, Loader2, WifiOff } from "lucide-react"

interface APIStatusIndicatorProps {
  isDemo: boolean
  isUpdating: boolean
  error: string | null
  loading: boolean
  warnings?: string[]
  onRetry?: () => void
}

export function APIStatusIndicator({ isDemo, isUpdating, error, loading, warnings, onRetry }: APIStatusIndicatorProps) {
  if (loading) {
    return (
      <Badge variant="outline" className="gap-1">
        <Loader2 className="h-3 w-3 animate-spin" />
        Loading...
      </Badge>
    )
  }

  if (isDemo) {
    return (
      <div className="flex items-center gap-1.5">
        <Badge variant="secondary" className="gap-1 opacity-80">
          <WifiOff className="h-3 w-3" />
          Offline Mode
        </Badge>
        {onRetry && (
          <button onClick={onRetry} className="p-1 rounded hover:bg-accent transition-colors" title="Retry fetching live data">
            <RefreshCw className="h-3 w-3 text-muted-foreground" />
          </button>
        )}
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center gap-1.5">
        <Badge variant="destructive" className="gap-1" title={error}>
          <AlertCircle className="h-3 w-3" />
          Connection Error
        </Badge>
        {onRetry && (
          <button onClick={onRetry} className="p-1 rounded hover:bg-accent transition-colors" title="Retry connection">
            <RefreshCw className="h-3 w-3 text-muted-foreground" />
          </button>
        )}
      </div>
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

  return (
    <Badge variant="default" className="gap-1">
      <CheckCircle className="h-3 w-3" />
      Live Data
      {isUpdating && <Loader2 className="h-3 w-3 animate-spin ml-0.5 opacity-60" />}
    </Badge>
  )
}
