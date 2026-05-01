import { useState, useEffect, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Plus, Trash2, Star, ArrowUpRight, ArrowDownRight, Search } from "lucide-react"
import { useLivePrices } from "@/hooks/use-live-price"
import { toast } from "sonner"

interface WatchlistItem {
  id: string
  symbol: string
  name: string | null
  notes: string | null
  sort_order: number
  added_at: string
}

interface ScreenerResult {
  symbol: string
  name: string
  price: number
  changePercent: number
  marketCap: number
  pe: number | null
  rsi: number | null
  sector: string | null
}

export function WatchlistPage() {
  const [items, setItems] = useState<WatchlistItem[]>([])
  const [loading, setLoading] = useState(true)
  const [addOpen, setAddOpen] = useState(false)
  const [searchResults, setSearchResults] = useState<ScreenerResult[]>([])
  const [searchQuery, setSearchQuery] = useState("")
  const [searching, setSearching] = useState(false)

  const symbols = items.map((i) => i.symbol)
  const livePrices = useLivePrices(symbols)

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/watchlist")
      if (res.ok) {
        const data = await res.json()
        setItems(data)
      }
    } catch {}
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const handleSearch = useCallback(async (q: string) => {
    setSearchQuery(q)
    if (q.length < 1) {
      setSearchResults([])
      return
    }
    setSearching(true)
    try {
      const res = await fetch(`/api/screener?q=${encodeURIComponent(q)}&limit=10`)
      if (res.ok) {
        const data = await res.json()
        setSearchResults(data.results || [])
      }
    } catch {}
    setSearching(false)
  }, [])

  const handleAdd = async (result: ScreenerResult) => {
    const already = items.find((i) => i.symbol === result.symbol)
    if (already) {
      toast.error(`${result.symbol} already in watchlist`)
      return
    }
    try {
      const res = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: result.symbol, name: result.name }),
      })
      if (res.ok) {
        toast.success(`Added ${result.symbol} to watchlist`)
        load()
      }
    } catch {}
  }

  const handleRemove = async (id: string, symbol: string) => {
    try {
      await fetch(`/api/watchlist?id=${id}`, { method: "DELETE" })
      toast.success(`Removed ${symbol}`)
      load()
    } catch {}
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Watchlist</h1>
          <p className="text-muted-foreground text-sm">Track stocks you're interested in</p>
        </div>
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4 mr-2" />Add Stock
        </Button>
      </div>

      {loading ? (
        <div className="text-center py-12 text-muted-foreground">Loading watchlist...</div>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12 text-muted-foreground">
            <Star className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No stocks in your watchlist yet.</p>
            <p className="text-sm mt-1">Click "Add Stock" to start tracking.</p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Symbol</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Price</TableHead>
                  <TableHead>Change</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => {
                  const price = livePrices[item.symbol]
                  const prevPrice = item.added_at ? price : undefined
                  return (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium">{item.symbol}</TableCell>
                      <TableCell className="text-muted-foreground">{item.name || item.symbol}</TableCell>
                      <TableCell>{price ? `$${price.toFixed(2)}` : "--"}</TableCell>
                      <TableCell>
                        {price ? (
                          <span className="text-muted-foreground text-sm">Live</span>
                        ) : (
                          <span className="text-muted-foreground text-sm">--</span>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm max-w-[200px] truncate">{item.notes || "--"}</TableCell>
                      <TableCell>
                        <Button variant="ghost" size="icon" onClick={() => handleRemove(item.id, item.symbol)}>
                          <Trash2 className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add to Watchlist</DialogTitle>
            <DialogDescription>Search for a stock to add to your watchlist</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search stocks..."
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="max-h-[300px] overflow-auto space-y-2">
              {searching && <div className="text-sm text-muted-foreground text-center py-4">Searching...</div>}
              {!searching && searchQuery && searchResults.length === 0 && (
                <div className="text-sm text-muted-foreground text-center py-4">No results found</div>
              )}
              {searchResults.map((r) => (
                <button
                  key={r.symbol}
                  onClick={() => { handleAdd(r); setAddOpen(false); setSearchQuery(""); setSearchResults([]) }}
                  className="w-full flex items-center justify-between p-3 rounded-lg hover:bg-accent transition-colors"
                >
                  <div className="text-left">
                    <div className="font-medium">{r.symbol}</div>
                    <div className="text-xs text-muted-foreground">{r.name}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm">${r.price?.toFixed(2)}</div>
                    <div className={`text-xs ${r.changePercent >= 0 ? "text-green-600" : "text-red-600"}`}>
                      {r.changePercent >= 0 ? "+" : ""}{r.changePercent?.toFixed(2)}%
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
