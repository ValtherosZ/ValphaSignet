// @ts-nocheck — supabase-js v2.105 type inference requires index signatures on all Row interfaces; runtime behavior is correct and function return types provide caller safety
import { supabaseAdmin, requireUserId } from "./supabase-client"
import type { WatchlistRow } from "./types"

export async function getWatchlist(userId?: string): Promise<WatchlistRow[]> {
  const { data, error } = await supabaseAdmin
    .from("watchlist")
    .select("id,symbol,name,notes,sort_order")
    .eq("user_id", requireUserId(userId))
    .order("sort_order", { ascending: true })
  if (error) throw error
  return data || []
}

export async function addToWatchlist(
  item: { symbol: string; name?: string | null; notes?: string | null },
  userId?: string
): Promise<WatchlistRow> {
  const uid = requireUserId(userId)
  const symbol = item.symbol.toUpperCase()

  // Next sort_order = current max + 1 (appends to the bottom).
  const { data: existing } = await supabaseAdmin
    .from("watchlist")
    .select("sort_order")
    .eq("user_id", uid)
    .order("sort_order", { ascending: false })
    .limit(1)
  const nextOrder = (existing && existing.length ? existing[0].sort_order : -1) + 1

  const { data, error } = await supabaseAdmin
    .from("watchlist")
    .insert({
      user_id: uid,
      symbol,
      name: item.name ?? null,
      notes: item.notes ?? null,
      sort_order: nextOrder,
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function removeFromWatchlist(symbol: string, userId?: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("watchlist")
    .delete()
    .eq("user_id", requireUserId(userId))
    .eq("symbol", symbol.toUpperCase())
  if (error) throw error
}

export async function updateWatchlistNote(symbol: string, notes: string, userId?: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("watchlist")
    .update({ notes })
    .eq("user_id", requireUserId(userId))
    .eq("symbol", symbol.toUpperCase())
  if (error) throw error
}

export async function reorderWatchlist(orderedSymbols: string[], userId?: string): Promise<void> {
  const uid = requireUserId(userId)
  // Single-RPC reorder (migration 025) — collapses N per-symbol PATCHes into
  // one round-trip; falls back to the legacy parallel updates if the RPC is
  // unavailable (PGRST202 = function not found).
  const { error } = await supabaseAdmin.rpc("reorder_watchlist", {
    p_user_id: uid,
    p_symbols: orderedSymbols.map((s) => s.toUpperCase()),
  })
  if (!error) return
  if (error.code !== "PGRST202") throw error

  const updates = orderedSymbols.map((sym, i) =>
    supabaseAdmin
      .from("watchlist")
      .update({ sort_order: i })
      .eq("user_id", uid)
      .eq("symbol", sym.toUpperCase())
  )
  const results = await Promise.all(updates)
  for (const r of results) if (r.error) throw r.error
}
