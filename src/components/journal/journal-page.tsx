import { useState, useEffect, useCallback } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { BookOpen, Plus, Star, MessageSquare } from "lucide-react"
import { toast } from "sonner"

interface ClosedTrade {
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

interface JournalEntry {
  id: string
  closed_trade_id: string | null
  symbol: string
  notes: string | null
  tags: string[]
  emotion: string | null
  lesson_learned: string | null
  rating: number | null
  created_at: string
}

const EMOTIONS = ["confident", "anxious", "fomo", "greedy", "panicked", "neutral", "patient", "impulsive"] as const
const EMOTION_COLORS: Record<string, string> = {
  confident: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
  anxious: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400",
  fomo: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
  greedy: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
  panicked: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  neutral: "bg-gray-100 text-gray-700 dark:bg-gray-900/30 dark:text-gray-400",
  patient: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
  impulsive: "bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-400",
}

export function JournalPage() {
  const [entries, setEntries] = useState<JournalEntry[]>([])
  const [trades, setTrades] = useState<ClosedTrade[]>([])
  const [loading, setLoading] = useState(true)
  const [addOpen, setAddOpen] = useState(false)
  const [viewEntry, setViewEntry] = useState<JournalEntry | null>(null)

  const load = useCallback(async () => {
    try {
      const [jRes, tRes] = await Promise.all([
        fetch("/api/journal"),
        fetch("/api/assets"),
      ])
      if (jRes.ok) setEntries(await jRes.json())
      if (tRes.ok) {
        const data = await tRes.json()
        setTrades(data.closedTrades || [])
      }
    } catch {}
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const unratedTrades = trades.filter(
    (t) => !entries.some((e) => e.closed_trade_id === t.id)
  )

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <BookOpen className="h-6 w-6" />Trade Journal
          </h1>
          <p className="text-muted-foreground text-sm">Reflect on your trades and improve your strategy</p>
        </div>
        <Button onClick={() => setAddOpen(true)} disabled={unratedTrades.length === 0}>
          <Plus className="h-4 w-4 mr-2" />New Entry
        </Button>
      </div>

      {loading ? (
        <div className="text-center py-12 text-muted-foreground">Loading journal...</div>
      ) : entries.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12 text-muted-foreground">
            <BookOpen className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No journal entries yet.</p>
            <p className="text-sm mt-1">
              {unratedTrades.length > 0
                ? `You have ${unratedTrades.length} unrated trade(s). Click "New Entry" to review them.`
                : "Close some positions to start journaling."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {entries.map((entry) => {
            const trade = trades.find((t) => t.id === entry.closed_trade_id)
            return (
              <Card key={entry.id} className="cursor-pointer hover:border-primary/50 transition-colors" onClick={() => setViewEntry(entry)}>
                <CardContent className="pt-6">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-lg">{entry.symbol}</span>
                        {trade && (
                          <Badge variant={trade.pnl >= 0 ? "default" : "destructive"}>
                            {trade.pnl >= 0 ? "+" : ""}${trade.pnl.toFixed(2)}
                          </Badge>
                        )}
                        {entry.emotion && (
                          <span className={`text-xs px-2 py-0.5 rounded-full ${EMOTION_COLORS[entry.emotion] || ""}`}>
                            {entry.emotion}
                          </span>
                        )}
                      </div>
                      {entry.notes && (
                        <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{entry.notes}</p>
                      )}
                      {entry.tags.length > 0 && (
                        <div className="flex gap-1 mt-2">
                          {entry.tags.map((tag) => (
                            <Badge key={tag} variant="outline" className="text-xs">{tag}</Badge>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      {entry.rating && (
                        <div className="flex">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star key={i} className={`h-3 w-3 ${i < entry.rating! ? "fill-yellow-400 text-yellow-400" : "text-muted-foreground"}`} />
                          ))}
                        </div>
                      )}
                      <span className="text-xs text-muted-foreground">{new Date(entry.created_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      <NewEntryDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        unratedTrades={unratedTrades}
        onCreated={load}
      />

      <ViewEntryDialog
        entry={viewEntry}
        trade={viewEntry ? trades.find((t) => t.id === viewEntry.closed_trade_id) || null : null}
        onClose={() => setViewEntry(null)}
        onDeleted={load}
      />
    </div>
  )
}

function NewEntryDialog({ open, onOpenChange, unratedTrades, onCreated }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  unratedTrades: ClosedTrade[]
  onCreated: () => void
}) {
  const [selectedTrade, setSelectedTrade] = useState<ClosedTrade | null>(null)
  const [notes, setNotes] = useState("")
  const [tags, setTags] = useState("")
  const [emotion, setEmotion] = useState<string>("neutral")
  const [lesson, setLesson] = useState("")
  const [rating, setRating] = useState(3)
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    if (!selectedTrade) return
    setSaving(true)
    try {
      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          closed_trade_id: selectedTrade.id,
          symbol: selectedTrade.symbol,
          notes,
          tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
          emotion,
          lesson_learned: lesson,
          rating,
        }),
      })
      if (res.ok) {
        toast.success("Journal entry saved")
        setNotes("")
        setTags("")
        setLesson("")
        setRating(3)
        setSelectedTrade(null)
        onOpenChange(false)
        onCreated()
      } else {
        toast.error("Failed to save entry")
      }
    } catch {
      toast.error("Failed to save entry")
    }
    setSaving(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New Journal Entry</DialogTitle>
          <DialogDescription>Reflect on a closed trade</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          {!selectedTrade ? (
            <div className="space-y-2">
              <label className="text-sm font-medium">Select Trade</label>
              <div className="max-h-[200px] overflow-auto space-y-1">
                {unratedTrades.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setSelectedTrade(t)}
                    className="w-full flex items-center justify-between p-3 rounded-lg hover:bg-accent transition-colors"
                  >
                    <span className="font-medium">{t.symbol}</span>
                    <span className={t.pnl >= 0 ? "text-green-600" : "text-red-600"}>
                      {t.pnl >= 0 ? "+" : ""}${t.pnl.toFixed(2)} ({t.pnl_percent >= 0 ? "+" : ""}{t.pnl_percent.toFixed(1)}%)
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
                <span className="font-medium">{selectedTrade.symbol}</span>
                <span className={selectedTrade.pnl >= 0 ? "text-green-600" : "text-red-600"}>
                  {selectedTrade.pnl >= 0 ? "+" : ""}${selectedTrade.pnl.toFixed(2)}
                </span>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Rating</label>
                <div className="flex gap-1">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <button key={i} onClick={() => setRating(i + 1)}>
                      <Star className={`h-6 w-6 ${i < rating ? "fill-yellow-400 text-yellow-400" : "text-muted-foreground"}`} />
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Emotion</label>
                <div className="flex flex-wrap gap-2">
                  {EMOTIONS.map((e) => (
                    <button
                      key={e}
                      onClick={() => setEmotion(e)}
                      className={`text-xs px-3 py-1 rounded-full transition-colors ${emotion === e ? EMOTION_COLORS[e] : "bg-muted text-muted-foreground"}`}
                    >
                      {e}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Notes</label>
                <Input placeholder="What happened during this trade?" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Tags (comma separated)</label>
                <Input placeholder="e.g. breakout, earnings, gap-up" value={tags} onChange={(e) => setTags(e.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Lesson Learned</label>
                <Input placeholder="What would you do differently?" value={lesson} onChange={(e) => setLesson(e.target.value)} />
              </div>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => { onOpenChange(false); setSelectedTrade(null) }}>Cancel</Button>
          {selectedTrade && (
            <Button onClick={handleSave} disabled={saving}>Save Entry</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ViewEntryDialog({ entry, trade, onClose, onDeleted }: {
  entry: JournalEntry | null
  trade: ClosedTrade | null
  onClose: () => void
  onDeleted: () => void
}) {
  const handleDelete = async () => {
    if (!entry) return
    try {
      await fetch(`/api/journal?id=${entry.id}`, { method: "DELETE" })
      toast.success("Entry deleted")
      onClose()
      onDeleted()
    } catch {}
  }

  if (!entry) return null

  return (
    <Dialog open={!!entry} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{entry.symbol} — Journal Entry</DialogTitle>
          {trade && (
            <DialogDescription>
              {trade.pnl >= 0 ? "+" : ""}${trade.pnl.toFixed(2)} ({trade.pnl_percent >= 0 ? "+" : ""}{trade.pnl_percent.toFixed(1)}%)
            </DialogDescription>
          )}
        </DialogHeader>
        <div className="space-y-4 py-4">
          {entry.rating && (
            <div className="flex gap-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star key={i} className={`h-5 w-5 ${i < entry.rating! ? "fill-yellow-400 text-yellow-400" : "text-muted-foreground"}`} />
              ))}
            </div>
          )}
          {entry.emotion && (
            <span className={`text-sm px-3 py-1 rounded-full ${EMOTION_COLORS[entry.emotion] || ""}`}>{entry.emotion}</span>
          )}
          {entry.notes && (
            <div>
              <label className="text-sm font-medium text-muted-foreground">Notes</label>
              <p className="text-sm mt-1">{entry.notes}</p>
            </div>
          )}
          {entry.tags.length > 0 && (
            <div className="flex gap-1">
              {entry.tags.map((tag) => (
                <Badge key={tag} variant="outline">{tag}</Badge>
              ))}
            </div>
          )}
          {entry.lesson_learned && (
            <div>
              <label className="text-sm font-medium text-muted-foreground">Lesson Learned</label>
              <p className="text-sm mt-1">{entry.lesson_learned}</p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="destructive" onClick={handleDelete}>Delete</Button>
          <Button variant="outline" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
