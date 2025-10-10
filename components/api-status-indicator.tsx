"use client"

import { Badge } from "@/components/ui/badge"
import { AlertCircle, CheckCircle, Clock } from "lucide-react"

interface APIStatusIndicatorProps {
  isDemo: boolean
  error: string | null
  loading: boolean
}

export function APIStatusIndicator({ isDemo, error, loading }: APIStatusIndicatorProps) {
  if (loading) {
    return (
      <Badge variant="outline" className="gap-1">
        <Clock className="h-3 w-3" />
        Loading...
      </Badge>
    )
  }

  if (error) {
    return (
      <Badge variant="destructive" className="gap-1" title={error}>
        <AlertCircle className="h-3 w-3" />
        API Error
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
