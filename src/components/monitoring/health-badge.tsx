import type { HealthStatus } from "@/lib/db/types"

const config: Record<HealthStatus, { bg: string; text: string; label: string }> = {
  healthy: { bg: "bg-green-100 dark:bg-green-900/30", text: "text-green-700 dark:text-green-400", label: "Healthy" },
  warning: { bg: "bg-yellow-100 dark:bg-yellow-900/30", text: "text-yellow-700 dark:text-yellow-400", label: "Warning" },
  danger: { bg: "bg-muted dark:bg-muted-foreground/30", text: "text-muted-foreground dark:text-muted-foreground", label: "Danger" },
}

export function statusForScore(score: number | null): HealthStatus {
  if (score === null) return "warning"
  if (score >= 70) return "healthy"
  if (score >= 40) return "warning"
  return "danger"
}

export function HealthBadge({ score }: { score: number | null }) {
  const status = statusForScore(score)
  const c = config[status]
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${c.bg} ${c.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${status === "healthy" ? "bg-green-500" : status === "warning" ? "bg-yellow-500" : "bg-muted-foreground"}`} />
      {score !== null ? score : "--"}
    </span>
  )
}
