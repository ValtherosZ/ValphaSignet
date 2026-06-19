// Singleton WebSocket client for the Go gateway's /ws trade fan-out.
// One connection per browser tab is shared across chart components; each
// registers callbacks keyed by symbol. Handles reconnect + resubscribe so a
// dropped socket (or Cloud Run's ~60m request cap) recovers transparently.

import { wsUrl, type GoTrade, type GoTradeMessage } from "@/lib/go-api"

type TradeHandler = (trades: GoTrade[]) => void

type Status = "idle" | "connecting" | "open" | "closed"

class FinnhubSocket {
  private ws: WebSocket | null = null
  private status: Status = "idle"
  private subs = new Map<string, Set<TradeHandler>>()
  private statusListeners = new Set<(s: Status) => void>()
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private backoff = 1000
  private manuallyClosed = false

  getStatus() {
    return this.status
  }

  onStatus(cb: (s: Status) => void): () => void {
    this.statusListeners.add(cb)
    cb(this.status)
    return () => this.statusListeners.delete(cb)
  }

  private setStatus(s: Status) {
    this.status = s
    this.statusListeners.forEach((cb) => cb(s))
  }

  /** Subscribe to trades for a symbol. Returns an unsubscribe function. */
  subscribe(symbol: string, handler: TradeHandler): () => void {
    const sym = symbol.toUpperCase()
    let set = this.subs.get(sym)
    const wasEmpty = !set || set.size === 0
    if (!set) {
      set = new Set()
      this.subs.set(sym, set)
    }
    set.add(handler)

    if (wasEmpty) this.sendSub(sym, "subscribe")
    this.connect()
    return () => this.unsubscribe(sym, handler)
  }

  private unsubscribe(symbol: string, handler: TradeHandler) {
    const set = this.subs.get(symbol)
    if (!set) return
    set.delete(handler)
    if (set.size === 0) {
      this.subs.delete(symbol)
      this.sendSub(symbol, "unsubscribe")
    }
  }

  connect() {
    const url = wsUrl()
    if (!url || this.ws || this.manuallyClosed) return
    this.setStatus("connecting")
    const ws = new WebSocket(url)
    this.ws = ws

    ws.onopen = () => {
      this.backoff = 1000
      this.setStatus("open")
      // Resubscribe everything (covers first connect AND reconnects).
      for (const sym of this.subs.keys()) this.sendRaw({ action: "subscribe", symbol: sym })
    }

    ws.onmessage = (ev) => {
      let msg: GoTradeMessage
      try {
        msg = JSON.parse(ev.data) as GoTradeMessage
      } catch {
        return
      }
      if (msg.type !== "trade" || !msg.data?.length) return
      const set = this.subs.get(msg.symbol)
      if (!set || set.size === 0) return
      set.forEach((cb) => cb(msg.data))
    }

    ws.onclose = () => {
      this.ws = null
      this.setStatus("closed")
      if (this.manuallyClosed || this.subs.size === 0) return
      this.scheduleReconnect()
    }

    ws.onerror = () => {
      // onclose will follow and trigger reconnect.
      ws.close()
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect()
    }, this.backoff)
    this.backoff = Math.min(this.backoff * 2, 15000)
  }

  private sendSub(symbol: string, action: "subscribe" | "unsubscribe") {
    if (this.sendRaw({ action, symbol })) return
    // Not open yet — connect() will replay active subscriptions on open.
    this.connect()
  }

  private sendRaw(payload: unknown): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false
    this.ws.send(JSON.stringify(payload))
    return true
  }
}

// Module singleton — one socket per tab.
export const finnhubSocket = new FinnhubSocket()
