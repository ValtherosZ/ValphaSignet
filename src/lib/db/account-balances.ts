import { supabase, getUserId } from "./supabase-client"
import type { BalanceEntry } from "./types"

export async function getBalanceEntries(limit = 100, userId?: string): Promise<BalanceEntry[]> {
  const { data, error } = await supabase
    .from("balance_entries")
    .select("*")
    .eq("user_id", getUserId(userId))
    .order("date", { ascending: false })
    .limit(limit)
  if (error) throw error
  return data
}

export async function addBalanceEntry(entry: {
  date: string
  balance: number
  type: BalanceEntry["type"]
  amount?: number | null
  note?: string | null
}, userId?: string): Promise<BalanceEntry> {
  const { data, error } = await supabase
    .from("balance_entries")
    .insert({
      user_id: getUserId(userId),
      date: entry.date,
      balance: entry.balance,
      type: entry.type,
      amount: entry.amount ?? null,
      note: entry.note ?? null,
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function deleteBalanceEntry(id: string): Promise<void> {
  const { error } = await supabase.from("balance_entries").delete().eq("id", id)
  if (error) throw error
}
