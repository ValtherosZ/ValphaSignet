import { supabase, getUserId } from "./supabase-client"

export interface WatchlistItem {
  id: string
  user_id: string
  symbol: string
  name: string | null
  notes: string | null
  sort_order: number
  added_at: string
}

export async function getWatchlist(): Promise<WatchlistItem[]> {
  const { data, error } = await supabase
    .from("watchlist")
    .select("*")
    .eq("user_id", getUserId())
    .order("sort_order", { ascending: true })
  if (error) throw error
  return data || []
}

export async function addToWatchlist(item: { symbol: string; name?: string; notes?: string }): Promise<WatchlistItem> {
  const { data, error } = await supabase
    .from("watchlist")
    .insert({
      user_id: getUserId(),
      symbol: item.symbol.toUpperCase(),
      name: item.name || item.symbol.toUpperCase(),
      notes: item.notes || null,
      sort_order: Date.now(),
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function removeFromWatchlist(id: string) {
  const { error } = await supabase.from("watchlist").delete().eq("id", id)
  if (error) throw error
}

export async function updateWatchlistNotes(id: string, notes: string) {
  const { error } = await supabase.from("watchlist").update({ notes }).eq("id", id)
  if (error) throw error
}
