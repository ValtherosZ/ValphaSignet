export interface Position {
  id: string
  symbol: string
  strategyId: string
  entryPrice: number
  shares: number
  stopLoss: number | null
  takeProfit: number | null
  openedAt: string
}

export interface Strategy {
  id: string
  name: string
  description: string
  color: string
}

export interface ClosedTrade {
  id: string
  symbol: string
  strategyId: string
  entryPrice: number
  exitPrice: number
  shares: number
  pnl: number
  pnlPercent: number
  closedAt: string
}

interface WalletState {
  cash: number
  positions: Position[]
  strategies: Strategy[]
  closedTrades: ClosedTrade[]
}

const STORAGE_KEY = "tradehub-wallet"

const defaultStrategies: Strategy[] = [
  { id: "swing", name: "Swing Trade", description: "Medium-term holds (days to weeks)", color: "bg-blue-500" },
  { id: "scalp", name: "Scalp", description: "Quick in-and-out trades", color: "bg-orange-500" },
  { id: "value", name: "Value Hold", description: "Long-term value investing", color: "bg-green-500" },
]

const defaultState: WalletState = {
  cash: 50000,
  positions: [],
  strategies: defaultStrategies,
  closedTrades: [],
}

function loadState(): WalletState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultState
    const parsed = JSON.parse(raw)
    return {
      cash: parsed.cash ?? defaultState.cash,
      positions: parsed.positions ?? [],
      strategies: parsed.strategies ?? defaultState.strategies,
      closedTrades: parsed.closedTrades ?? [],
    }
  } catch {
    return defaultState
  }
}

function saveState(state: WalletState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {}
}

function uid(): string {
  return Math.random().toString(36).substring(2, 11) + Date.now().toString(36)
}

export class WalletStore {
  private _state: WalletState
  private _snapshot: WalletState
  private listeners = new Set<() => void>()

  constructor() {
    this._state = loadState()
    this._snapshot = this._state
  }

  snapshot = (): WalletState => this._snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private emit() {
    this._snapshot = this._state
    const listeners = Array.from(this.listeners)
    for (const l of listeners) l()
  }

  get cash() { return this._state.cash }
  get positions() { return this._state.positions }
  get strategies() { return this._state.strategies }
  get closedTrades() { return this._state.closedTrades }

  addPosition(p: Omit<Position, "id" | "openedAt">) {
    const position: Position = { ...p, id: uid(), openedAt: new Date().toISOString() }
    this._state = { ...this._state, positions: [...this._state.positions, position], cash: this._state.cash - p.entryPrice * p.shares }
    saveState(this._state)
    this.emit()
  }

  closePosition(id: string, exitPrice: number) {
    const pos = this._state.positions.find((p) => p.id === id)
    if (!pos) return
    const pnl = (exitPrice - pos.entryPrice) * pos.shares
    const pnlPercent = ((exitPrice - pos.entryPrice) / pos.entryPrice) * 100
    const trade: ClosedTrade = {
      id: uid(),
      symbol: pos.symbol,
      strategyId: pos.strategyId,
      entryPrice: pos.entryPrice,
      exitPrice,
      shares: pos.shares,
      pnl,
      pnlPercent,
      closedAt: new Date().toISOString(),
    }
    this._state = {
      ...this._state,
      closedTrades: [trade, ...this._state.closedTrades],
      positions: this._state.positions.filter((p) => p.id !== id),
      cash: this._state.cash + exitPrice * pos.shares,
    }
    saveState(this._state)
    this.emit()
  }

  updatePosition(id: string, updates: Partial<Pick<Position, "stopLoss" | "takeProfit">>) {
    this._state = { ...this._state, positions: this._state.positions.map((p) => (p.id === id ? { ...p, ...updates } : p)) }
    saveState(this._state)
    this.emit()
  }

  addStrategy(s: Omit<Strategy, "id">) {
    const strategy: Strategy = { ...s, id: uid() }
    this._state = { ...this._state, strategies: [...this._state.strategies, strategy] }
    saveState(this._state)
    this.emit()
  }

  deleteStrategy(id: string) {
    this._state = { ...this._state, strategies: this._state.strategies.filter((s) => s.id !== id) }
    saveState(this._state)
    this.emit()
  }

  resetWallet() {
    this._state = { ...defaultState, strategies: [...defaultState.strategies] }
    saveState(this._state)
    this.emit()
  }
}

export const walletStore = new WalletStore()

import { useSyncExternalStore } from "react"

const serverSnapshot: WalletState = {
  cash: 10000,
  positions: [],
  strategies: [
    { id: "swing", name: "Swing Trade", description: "Multi-day momentum plays", color: "bg-blue-500" },
    { id: "day", name: "Day Trade", description: "Intraday scalping", color: "bg-green-500" },
  ],
  closedTrades: [],
}

export function useWalletStore(): WalletState {
  return useSyncExternalStore(walletStore.subscribe, walletStore.snapshot, () => serverSnapshot)
}
