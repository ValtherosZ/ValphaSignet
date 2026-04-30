type TradeHandler = (data: { symbol: string; price: number; volume: number; timestamp: number }) => void
type StatusHandler = (status: "connected" | "disconnected" | "reconnecting") => void

class FinnhubWebSocket {
  private ws: WebSocket | null = null
  private token: string | null = null
  private subscriptions = new Set<string>()
  private tradeHandlers = new Set<TradeHandler>()
  private statusHandlers = new Set<StatusHandler>()
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectAttempts = 0
  private maxReconnectDelay = 60_000
  private maxReconnectAttempts = 3
  private status: "connected" | "disconnected" | "reconnecting" = "disconnected"
  private intentionalClose = false
  private rateLimited = false

  connect(token: string) {
    if (this.rateLimited) return
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return
    }

    this.token = token
    this.intentionalClose = false
    this.setStatus("reconnecting")

    try {
      this.ws = new WebSocket(`wss://ws.finnhub.io?token=${token}`)

      this.ws.onopen = () => {
        this.reconnectAttempts = 0
        this.rateLimited = false
        this.setStatus("connected")
        this.subscriptions.forEach((symbol) => {
          this.ws?.send(JSON.stringify({ type: "subscribe", symbol }))
        })
      }

      this.ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data)
          if (msg.type === "trade" && Array.isArray(msg.data)) {
            for (const trade of msg.data) {
              const handlers = Array.from(this.tradeHandlers)
              for (const handler of handlers) {
                handler({
                  symbol: trade.s,
                  price: trade.p,
                  volume: trade.v,
                  timestamp: trade.t,
                })
              }
            }
          }
        } catch {}
      }

      this.ws.onclose = (event) => {
        if (event.code === 4290 || event.reason?.includes("429")) {
          this.rateLimited = true
          this.setStatus("disconnected")
          return
        }
        if (!this.intentionalClose) {
          this.setStatus("reconnecting")
          this.scheduleReconnect()
        } else {
          this.setStatus("disconnected")
        }
      }

      this.ws.onerror = () => {
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
          this.rateLimited = true
          this.setStatus("disconnected")
          return
        }
        this.ws?.close()
      }
    } catch {
      this.scheduleReconnect()
    }
  }

  subscribe(symbol: string) {
    if (this.subscriptions.has(symbol)) return
    this.subscriptions.add(symbol)
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "subscribe", symbol }))
    }
  }

  unsubscribe(symbol: string) {
    if (!this.subscriptions.has(symbol)) return
    this.subscriptions.delete(symbol)
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: "unsubscribe", symbol }))
    }
  }

  onTrade(handler: TradeHandler): () => void {
    this.tradeHandlers.add(handler)
    return () => { this.tradeHandlers.delete(handler) }
  }

  onStatusChange(handler: StatusHandler): () => void {
    this.statusHandlers.add(handler)
    handler(this.status)
    return () => { this.statusHandlers.delete(handler) }
  }

  disconnect() {
    this.intentionalClose = true
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.ws?.close()
    this.ws = null
    this.subscriptions.clear()
    this.tradeHandlers.clear()
    this.statusHandlers.clear()
    this.setStatus("disconnected")
  }

  private setStatus(status: "connected" | "disconnected" | "reconnecting") {
    this.status = status
    const handlers = Array.from(this.statusHandlers)
    for (const handler of handlers) {
      handler(status)
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.rateLimited = true
      this.setStatus("disconnected")
      return
    }
    const delay = Math.min(5000 * Math.pow(2, this.reconnectAttempts), this.maxReconnectDelay)
    this.reconnectAttempts++
    this.reconnectTimer = setTimeout(() => {
      if (this.token && !this.intentionalClose) {
        this.connect(this.token)
      }
    }, delay)
  }
}

export const finnhubWS = new FinnhubWebSocket()
