import { useEffect, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import { Search } from "lucide-react"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"

interface StockSearchPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

interface ScreenerResult {
  symbol: string
  name: string
  changePercent?: number
}

/**
 * Cmd+K stock search palette (shadcn Command inside a Dialog).
 * Queries the existing /api/screener endpoint and navigates to /stock/$symbol.
 */
export function StockSearchPalette({ open, onOpenChange }: StockSearchPaletteProps) {
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<ScreenerResult[]>([])
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    const q = query.trim()
    if (!q) {
      setResults([])
      setLoading(false)
      return
    }
    setLoading(true)
    const id = window.setTimeout(() => {
      fetch(`/api/screener?q=${encodeURIComponent(q)}&limit=10`)
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .then((j) => setResults(Array.isArray(j?.results) ? j.results : []))
        .catch(() => setResults([]))
        .finally(() => setLoading(false))
    }, 250)
    return () => window.clearTimeout(id)
  }, [query])

  const go = (symbol: string) => {
    onOpenChange(false)
    setQuery("")
    navigate({ to: "/stock/$symbol", params: { symbol } })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0">
        <Command shouldFilter={false} className="rounded-lg">
          <CommandInput
            placeholder="Search stocks by symbol or name…"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList>
            <CommandEmpty>
              {loading ? "Searching…" : query ? "No results." : "Start typing to search."}
            </CommandEmpty>
            {results.map((r) => (
              <CommandItem key={r.symbol} value={r.symbol} onSelect={() => go(r.symbol)}>
                <Search className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">{r.symbol}</span>
                <span className="truncate text-muted-foreground">{r.name}</span>
                {typeof r.changePercent === "number" && (
                  <span
                    className={`ml-auto text-xs ${r.changePercent >= 0 ? "text-emerald-600" : "text-muted-foreground"}`}
                  >
                    {r.changePercent >= 0 ? "+" : ""}
                    {r.changePercent.toFixed(2)}%
                  </span>
                )}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
