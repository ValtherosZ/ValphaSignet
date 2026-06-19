// React hook over the shared Go gateway WebSocket. Subscribes to a symbol on
// mount, streams clean trade ticks to the caller, and unsubscribes on unmount.
// `onTrade` is kept in a ref so the socket subscription is stable across renders.

import { useEffect, useRef, useState } from "react"
import { finnhubSocket } from "@/lib/finnhub-socket"
import { isGoApiEnabled, type GoTrade } from "@/lib/go-api"

export type SocketStatus = "idle" | "connecting" | "open" | "closed"

export function useFinnhubSocket(
  symbol: string | null,
  onTrade: (trades: GoTrade[]) => void,
): SocketStatus {
  const enabled = isGoApiEnabled()
  const cbRef = useRef(onTrade)
  cbRef.current = onTrade
  const [status, setStatus] = useState<SocketStatus>("idle")

  // Track connection status (shared across all hook instances).
  useEffect(() => {
    if (!enabled) return
    return finnhubSocket.onStatus(setStatus)
  }, [enabled])

  // Subscribe to the symbol; re-subscribe when it changes.
  useEffect(() => {
    if (!enabled || !symbol) return
    const unsub = finnhubSocket.subscribe(symbol, (trades) => cbRef.current(trades))
    return unsub
  }, [enabled, symbol])

  return enabled ? status : "idle"
}
