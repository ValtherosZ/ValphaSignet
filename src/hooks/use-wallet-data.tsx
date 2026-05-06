import { useState, useEffect, useCallback, createContext, useContext, type ReactNode } from "react"
import { useLivePrices } from "@/hooks/use-live-price"

let _reloadVersion = 0
const _reloadListeners = new Set<() => void>()

export function signalWalletReload() {
  _reloadVersion++
  for (const l of Array.from(_reloadListeners)) l()
}

function useReloadVersion() {
  const [v, setV] = useState(_reloadVersion)
  useEffect(() => {
    const handler = () => setV(_reloadVersion)
    _reloadListeners.add(handler)
    return () => { _reloadListeners.delete(handler) }
  }, [])
  return v
}

export interface WalletPosition {
  id: string
  symbol: string
  name: string
  quantity: number
  average_cost: number
  strategy_id: string | null
  stop_loss: number | null
  take_profit: number | null
  notes: string | null
}

export interface WalletStrategy {
  id: string
  name: string
  description: string | null
  color: string
}

export interface WalletClosedTrade {
  id: string
  symbol: string
  strategy_id: string | null
  entry_price: number
  exit_price: number
  quantity: number
  pnl: number
  pnl_percent: number
  closed_at: string
}

export interface WalletData {
  positions: WalletPosition[]
  strategies: WalletStrategy[]
  closedTrades: WalletClosedTrade[]
  cash: number
  loading: boolean
  error: string | null
  reload: () => void
  livePrices: Record<string, number>
}

export function useWalletData(): WalletData {
  const [positions, setPositions] = useState<WalletPosition[]>([])
  const [strategies, setStrategies] = useState<WalletStrategy[]>([])
  const [closedTrades, setClosedTrades] = useState<WalletClosedTrade[]>([])
  const [cash, setCash] = useState(50000)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setError(null)
      const res = await fetch("/api/assets")
      if (!res.ok) {
        setError(`Failed to load wallet data (${res.status})`)
        return
      }
      const data = await res.json()
      setPositions(data.positions || [])
      setStrategies(data.strategies || [])
      setClosedTrades(data.closedTrades || [])
      setCash(data.cash ?? 50000)
    } catch (err) {
      console.error("Failed to load wallet:", err)
      setError("Network error — check your connection")
    } finally {
      setLoading(false)
    }
  }, [])

  const reload = useCallback(async () => {
    setLoading(true)
    await load()
  }, [load])

  const reloadVer = useReloadVersion()

  useEffect(() => {
    load()
    const interval = setInterval(load, 30000)
    return () => clearInterval(interval)
  }, [load, reloadVer])

  const symbols = positions.map((p) => p.symbol)
  const livePrices = useLivePrices(symbols)

  return { positions, strategies, closedTrades, cash, loading, error, reload, livePrices }
}

const WalletDataContext = createContext<WalletData | null>(null)

export function WalletDataProvider({ children }: { children: ReactNode }) {
  const data = useWalletData()
  return <WalletDataContext.Provider value={data}>{children}</WalletDataContext.Provider>
}

export function useWalletContext(): WalletData {
  const ctx = useContext(WalletDataContext)
  if (!ctx) throw new Error("useWalletContext must be used within WalletDataProvider")
  return ctx
}
