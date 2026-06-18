import { useState, useEffect, useRef, useCallback } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Calculator, TrendingDown, TrendingUp, DollarSign, Search, X, Loader2 } from "lucide-react"

interface ScreenerResult {
  symbol: string
  name: string
  price: number
  change: number
  changePercent: number
}

export function TradeCalculator() {
  const [stockQuery, setStockQuery] = useState("")
  const [searchResults, setSearchResults] = useState<ScreenerResult[]>([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [activeIdx, setActiveIdx] = useState(-1)
  const [selectedStock, setSelectedStock] = useState<ScreenerResult | null>(null)

  const [accountSize, setAccountSize] = useState("50000")
  const [riskPercent, setRiskPercent] = useState("2")
  const [entryPrice, setEntryPrice] = useState("")
  const [stopLoss, setStopLoss] = useState("")
  const [takeProfit, setTakeProfit] = useState("")

  const searchRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const doSearch = useCallback(async (q: string) => {
    if (abortRef.current) abortRef.current.abort()
    if (!q || q.length < 1) {
      setSearchResults([])
      setSearchOpen(false)
      setSearchLoading(false)
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setSearchLoading(true)
    try {
      const res = await fetch(`/api/screener?q=${encodeURIComponent(q)}&limit=8`, { signal: controller.signal })
      if (!res.ok) throw new Error("failed")
      const data = await res.json()
      setSearchResults(data.results || [])
      setSearchOpen((data.results || []).length > 0)
      setActiveIdx(-1)
    } catch {
      if (!controller.signal.aborted) setSearchResults([])
    } finally {
      if (!controller.signal.aborted) setSearchLoading(false)
    }
  }, [])

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => doSearch(stockQuery.trim()), 300)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
      if (abortRef.current) abortRef.current.abort()
    }
  }, [stockQuery, doSearch])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  const handleSelectStock = (stock: ScreenerResult) => {
    setSelectedStock(stock)
    setEntryPrice(stock.price.toFixed(2))
    setStockQuery("")
    setSearchOpen(false)
    setSearchResults([])
  }

  const handleClearStock = () => {
    setSelectedStock(null)
    setEntryPrice("")
    setStopLoss("")
    setTakeProfit("")
  }

  const handleSearchKeyDown = (e: React.KeyboardEvent) => {
    if (!searchOpen || searchResults.length === 0) return
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActiveIdx((prev) => (prev < searchResults.length - 1 ? prev + 1 : 0))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActiveIdx((prev) => (prev > 0 ? prev - 1 : searchResults.length - 1))
    } else if (e.key === "Enter" && activeIdx >= 0) {
      e.preventDefault()
      handleSelectStock(searchResults[activeIdx])
    } else if (e.key === "Escape") {
      setSearchOpen(false)
    }
  }

  const account = parseFloat(accountSize) || 0
  const riskPct = parseFloat(riskPercent) || 0
  const entry = parseFloat(entryPrice) || 0
  const sl = parseFloat(stopLoss) || 0
  const tp = parseFloat(takeProfit) || 0

  const riskPerShare = entry && sl ? Math.abs(entry - sl) : 0
  const dollarRisk = account * (riskPct / 100)
  const positionSize = riskPerShare > 0 ? Math.floor(dollarRisk / riskPerShare) : 0
  const totalCost = entry * positionSize
  const rrRatio = riskPerShare > 0 && tp ? Math.abs(tp - entry) / riskPerShare : 0
  const potentialLoss = positionSize * riskPerShare
  const potentialGain = tp && entry ? positionSize * Math.abs(tp - entry) : 0

  const slPct = entry > 0 && sl > 0 ? ((Math.abs(entry - sl) / entry) * 100).toFixed(2) : null
  const tpPct = entry > 0 && tp > 0 ? ((Math.abs(tp - entry) / entry) * 100).toFixed(2) : null

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl md:text-2xl font-bold flex items-center gap-2">
          <Calculator className="h-6 w-6" />Trade Calculator
        </h1>
        <p className="text-muted-foreground text-sm">Search a stock, set your risk, and calculate the optimal position size</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Select Stock</CardTitle>
              <CardDescription>Search by symbol or company name</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {selectedStock ? (
                <div className="flex items-center justify-between p-3 rounded-lg border bg-accent/50">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-lg">{selectedStock.symbol}</span>
                      <span className="text-sm text-muted-foreground">{selectedStock.name}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="font-semibold">${selectedStock.price.toFixed(2)}</span>
                      <span className={`text-xs flex items-center ${selectedStock.changePercent >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
                        {selectedStock.changePercent >= 0 ? <TrendingUp className="h-3 w-3 mr-0.5" /> : <TrendingDown className="h-3 w-3 mr-0.5" />}
                        {selectedStock.changePercent >= 0 ? "+" : ""}{selectedStock.changePercent.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" onClick={handleClearStock}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div ref={searchRef} className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                  <Input
                    type="text"
                    placeholder="Search stock (e.g. AAPL, Tesla...)"
                    value={stockQuery}
                    onChange={(e) => setStockQuery(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    onFocus={() => { if (searchResults.length > 0) setSearchOpen(true) }}
                    className="pl-10"
                  />
                  {searchLoading && (
                    <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground animate-spin" />
                  )}
                  {searchOpen && searchResults.length > 0 && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-popover border rounded-lg shadow-lg z-50 max-h-64 overflow-y-auto scrollbar-none">
                      {searchResults.map((r, i) => (
                        <button
                          key={r.symbol}
                          onClick={() => handleSelectStock(r)}
                          className={`w-full text-left px-3 py-2.5 border-b last:border-b-0 transition-colors ${i === activeIdx ? "bg-accent" : "hover:bg-accent/50"}`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-bold text-sm">{r.symbol}</span>
                              <span className="text-xs text-muted-foreground truncate max-w-[140px]">{r.name}</span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="font-medium text-sm">${r.price.toFixed(2)}</span>
                              <span className={`text-xs flex items-center ${r.changePercent >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
                                {r.changePercent >= 0 ? "+" : ""}{r.changePercent.toFixed(2)}%
                              </span>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Account Size ($)</label>
                  <Input type="number" value={accountSize} onChange={(e) => setAccountSize(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Risk Per Trade (%)</label>
                  <Input type="number" step="0.5" min="0.1" max="100" value={riskPercent} onChange={(e) => setRiskPercent(e.target.value)} />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Entry Price ($) {selectedStock && <span className="text-xs text-muted-foreground">(auto-filled from {selectedStock.symbol})</span>}
                </label>
                <Input type="number" step="0.01" placeholder="e.g. 150.00" value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-muted-foreground">
                    Stop Loss ($) {slPct && <span className="text-xs text-muted-foreground">({slPct}%)</span>}
                  </label>
                  <Input type="number" step="0.01" placeholder="e.g. 145.00" value={stopLoss} onChange={(e) => setStopLoss(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-green-500">
                    Take Profit ($) {tpPct && <span className="text-xs text-muted-foreground">({tpPct}%)</span>}
                  </label>
                  <Input type="number" step="0.01" placeholder="e.g. 165.00" value={takeProfit} onChange={(e) => setTakeProfit(e.target.value)} />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Position Size</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl md:text-4xl font-bold">{positionSize} <span className="text-lg text-muted-foreground font-normal">shares</span></div>
              <div className="text-sm text-muted-foreground mt-1">
                Total cost: ${totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              {positionSize > 0 && (
                <div className="text-xs text-muted-foreground mt-1">
                  {((totalCost / account) * 100).toFixed(1)}% of account
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                  <DollarSign className="h-4 w-4" />Dollar Risk
                </div>
                <div className="text-xl md:text-2xl font-bold">${dollarRisk.toFixed(2)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                  <TrendingDown className="h-4 w-4" />Max Loss
                </div>
                <div className="text-xl md:text-2xl font-bold text-muted-foreground">${potentialLoss.toFixed(2)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-sm text-green-600 mb-1">
                  <TrendingUp className="h-4 w-4" />Target Gain
                </div>
                <div className="text-xl md:text-2xl font-bold text-green-600">${potentialGain.toFixed(2)}</div>
              </CardContent>
            </Card>
          </div>

          {rrRatio > 0 && (
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm text-muted-foreground">Risk:Reward Ratio</div>
                    <div className="text-2xl md:text-3xl font-bold">{rrRatio.toFixed(1)}:1</div>
                  </div>
                  <div className={`text-lg font-semibold px-3 py-1 rounded-full ${
                    rrRatio >= 3 ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" :
                    rrRatio >= 2 ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" :
                    rrRatio >= 1 ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400" :
                    "bg-muted text-muted-foreground dark:bg-muted-foreground/30 dark:text-muted-foreground"
                  }`}>
                    {rrRatio >= 3 ? "Excellent" : rrRatio >= 2 ? "Good" : rrRatio >= 1 ? "Fair" : "Poor"}
                  </div>
                </div>
                {riskPerShare > 0 && (
                  <div className="mt-3 text-sm text-muted-foreground">
                    Risk/share: ${riskPerShare.toFixed(2)}
                    {tp > 0 && <> | Reward/share: ${Math.abs(tp - entry).toFixed(2)}</>}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
