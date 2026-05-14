import { useState, useEffect, useRef, useCallback } from "react"
import { useNavigate } from "@tanstack/react-router"
import { Search, TrendingUp, TrendingDown, Loader2, Sparkles, ExternalLink, Plus } from "lucide-react"
import { Input } from "@/components/ui/input"
import * as tradeDialog from "@/lib/store/trade-dialog-store"
import { toast } from "sonner"

interface ScreenerResult {
  symbol: string
  name: string
  price: number
  change: number
  changePercent: number
  volume: number
  marketCap: number | null
  pe: number | null
  pb: number | null
  divYield: number | null
  rsi: number | null
  sector: string | null
  industry: string | null
  weekPerf: number | null
  high52: number | null
  low52: number | null
}

interface StockSearchDropdownProps {
  value: string
  onChange: (v: string) => void
  onStockSelect?: (result: { symbol: string; name: string; price: number }) => void
}

export function StockSearchDropdown({ value, onChange, onStockSelect }: StockSearchDropdownProps) {
  const [results, setResults] = useState<ScreenerResult[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [aiLoading, setAiLoading] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const navigate = useNavigate()

  const doSearch = useCallback(async (q: string) => {
    if (abortRef.current) abortRef.current.abort()
    if (!q || q.length < 1) {
      setResults([])
      setOpen(false)
      setLoading(false)
      return
    }

    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)

    try {
      const res = await fetch(`/api/screener?q=${encodeURIComponent(q)}&limit=10`, {
        signal: controller.signal,
      })
      if (!res.ok) throw new Error("failed")
      const data = await res.json()
      setResults(data.results || [])
      setOpen((data.results || []).length > 0)
      setActiveIndex(-1)
    } catch {
      if (!controller.signal.aborted) setResults([])
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => doSearch(value.trim()), 300)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
      if (abortRef.current) abortRef.current.abort()
    }
  }, [value, doSearch])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  const handleSelect = (result: ScreenerResult) => {
    setOpen(false)
    onChange("")
    if (onStockSelect) {
      onStockSelect(result)
    } else {
      tradeDialog.openTradeDialog(result.symbol)
    }
  }

  const handleQuickAdd = async (e: React.MouseEvent, result: ScreenerResult) => {
    e.stopPropagation()
    try {
      const res = await fetch("/api/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol: result.symbol.toUpperCase(),
          name: result.name,
          average_cost: result.price,
          quantity: 1,
        }),
      })
      if (res.ok) {
        toast.success(`Added ${result.symbol} @ $${result.price.toFixed(2)}`)
        setOpen(false)
        onChange("")
      } else {
        const data = await res.json().catch(() => ({}))
        toast.error(data.error || "Failed to add position")
      }
    } catch {
      toast.error("Network error — check your connection")
    }
  }

  const handleViewStock = (e: React.MouseEvent, symbol: string) => {
    e.stopPropagation()
    setOpen(false)
    onChange("")
    navigate({ to: `/stock/${symbol}` })
  }

  const handleAI = async (e: React.MouseEvent, result: ScreenerResult) => {
    e.stopPropagation()
    setAiLoading(result.symbol)
    try {
      const res = await fetch("/api/ai-analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "analysis", symbol: result.symbol, marketData: result }),
      })
      const data = await res.json()
      toast.info(`AI: ${result.symbol}`, {
        description: data.analysis || data.error || "No analysis available",
        duration: 10000,
      })
    } catch {
      toast.error("AI analysis failed")
    } finally {
      setAiLoading(null)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open || results.length === 0) return

    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActiveIndex((prev) => (prev < results.length - 1 ? prev + 1 : 0))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActiveIndex((prev) => (prev > 0 ? prev - 1 : results.length - 1))
    } else if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault()
      handleSelect(results[activeIndex])
    } else if (e.key === "Escape") {
      setOpen(false)
    }
  }

  return (
    <div ref={containerRef} className="relative flex-1 max-w-md z-50" style={{ touchAction: "manipulation" }}>
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none z-10" />
      <Input
        type="text"
        placeholder="Search stocks..."
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        onFocus={() => { if (results.length > 0) setOpen(true) }}
        className="pl-10"
      />
      {loading && (
        <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground animate-spin" />
      )}

      {open && results.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-popover border rounded-lg shadow-lg z-50 max-h-[420px] overflow-y-auto">
          {results.map((r, i) => (
            <button
              key={r.symbol}
              onClick={() => handleSelect(r)}
              className={`w-full text-left px-3 py-2.5 border-b last:border-b-0 transition-colors ${
                i === activeIndex ? "bg-accent" : "hover:bg-accent/50"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-sm">{r.symbol}</span>
                  <span className="text-xs text-muted-foreground truncate max-w-[120px]">{r.name}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={(e) => handleQuickAdd(e, r)}
                    className="p-1 rounded hover:bg-green-500/20 transition-colors"
                    title="Quick Add Position"
                  >
                    <Plus className="h-3 w-3 text-green-500" />
                  </button>
                  <button
                    onClick={(e) => handleViewStock(e, r.symbol)}
                    className="p-1 rounded hover:bg-accent/80 transition-colors"
                    title="View Details"
                  >
                    <ExternalLink className="h-3 w-3 text-muted-foreground" />
                  </button>
                  <button
                    onClick={(e) => handleAI(e, r)}
                    className="p-1 rounded hover:bg-accent/80 transition-colors"
                    title="AI Analysis"
                  >
                    {aiLoading === r.symbol ? (
                      <Loader2 className="h-3 w-3 text-purple-500 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3 text-purple-500" />
                    )}
                  </button>
                  <span className="font-medium text-sm">${r.price.toFixed(2)}</span>
                  <span
                    className={`text-xs flex items-center gap-0.5 ${
                      r.changePercent >= 0 ? "text-green-600" : "text-red-600"
                    }`}
                  >
                    {r.changePercent >= 0 ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : (
                      <TrendingDown className="h-3 w-3" />
                    )}
                    {Math.abs(r.changePercent).toFixed(2)}%
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3 mt-1 text-[11px] text-muted-foreground">
                {r.marketCap !== null && <span>MCap: {fmtCap(r.marketCap)}</span>}
                {r.pe !== null && <span>P/E: {r.pe.toFixed(1)}</span>}
                {r.rsi !== null && <span>RSI: {rsiLabel(r.rsi)}</span>}
                {r.sector && <span className="truncate max-w-[100px]">{r.sector}</span>}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function fmtCap(n: number): string {
  if (n >= 1e12) return (n / 1e12).toFixed(1) + "T"
  if (n >= 1e9) return (n / 1e9).toFixed(1) + "B"
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M"
  return (n / 1e3).toFixed(0) + "K"
}

function rsiLabel(rsi: number): string {
  const val = rsi.toFixed(0)
  if (rsi < 30) return `${val} (oversold)`
  if (rsi > 70) return `${val} (overbought)`
  return val
}
