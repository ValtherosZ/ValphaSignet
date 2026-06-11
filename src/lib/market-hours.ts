// US equity market-hours helper. Pure date math via Intl (no DOM), so it's safe
// to call on both client and server. Handles EST/EDT automatically. Covers
// weekends + regular session hours only — US market holidays are not yet modeled
// (acceptable: a holiday just means we poll at the open cadence on a closed day).
import { POLL } from "@/lib/config/polling"

export function isMarketOpen(at: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(at)
  const get = (t: string) => parts.find((p) => p.type === t)?.value || ""

  const wd = get("weekday")
  if (wd === "Sat" || wd === "Sun") return false

  let hour = parseInt(get("hour"), 10)
  if (hour === 24) hour = 0 // some runtimes emit "24" for midnight
  const minute = parseInt(get("minute"), 10)
  const mins = hour * 60 + minute

  return mins >= 9 * 60 + 30 && mins < 16 * 60 // 09:30 ≤ t < 16:00 ET
}

// Market-aware quote refetch interval (ms).
export function quoteRefetchMs(): number {
  return isMarketOpen() ? POLL.quotesOpen : POLL.quotesClosed
}
