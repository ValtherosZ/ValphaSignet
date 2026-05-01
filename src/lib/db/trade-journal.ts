import { supabase, getUserId } from "./supabase-client"

export interface TradeJournalEntry {
  id: string
  user_id: string
  closed_trade_id: string | null
  symbol: string
  notes: string | null
  tags: string[]
  emotion: string | null
  lesson_learned: string | null
  rating: number | null
  created_at: string
  updated_at: string
}

export async function getJournalEntries(limit = 50): Promise<TradeJournalEntry[]> {
  const { data, error } = await supabase
    .from("trade_journal")
    .select("*")
    .eq("user_id", getUserId())
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

export async function getJournalByTrade(closedTradeId: string): Promise<TradeJournalEntry | null> {
  const { data, error } = await supabase
    .from("trade_journal")
    .select("*")
    .eq("closed_trade_id", closedTradeId)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function createJournalEntry(entry: {
  closed_trade_id?: string
  symbol: string
  notes?: string
  tags?: string[]
  emotion?: string
  lesson_learned?: string
  rating?: number
}): Promise<TradeJournalEntry> {
  const { data, error } = await supabase
    .from("trade_journal")
    .insert({
      user_id: getUserId(),
      closed_trade_id: entry.closed_trade_id || null,
      symbol: entry.symbol.toUpperCase(),
      notes: entry.notes || null,
      tags: entry.tags || [],
      emotion: entry.emotion || null,
      lesson_learned: entry.lesson_learned || null,
      rating: entry.rating || null,
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function updateJournalEntry(id: string, updates: Partial<Pick<TradeJournalEntry, "notes" | "tags" | "emotion" | "lesson_learned" | "rating">>) {
  const { data, error } = await supabase.from("trade_journal").update(updates).eq("id", id).select().single()
  if (error) throw error
  return data
}

export async function deleteJournalEntry(id: string) {
  const { error } = await supabase.from("trade_journal").delete().eq("id", id)
  if (error) throw error
}
