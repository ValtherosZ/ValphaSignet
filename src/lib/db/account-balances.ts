// @ts-nocheck — supabase-js v2.105 type inference requires index signatures on all Row interfaces; runtime behavior is correct and function return types provide caller safety
import { supabaseAdmin, requireUserId } from "./supabase-client"
import type { BalanceEntry } from "./types"

export async function getBalanceEntries(limit = 100, userId?: string): Promise<BalanceEntry[]> {
  const { data, error } = await supabaseAdmin
    .from("balance_entries")
    .select("id,date,balance,type,amount,note")
    .eq("user_id", requireUserId(userId))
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
  const { data, error } = await supabaseAdmin
    .from("balance_entries")
    .insert({
      user_id: requireUserId(userId),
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

export async function deleteBalanceEntry(id: string, userId?: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("balance_entries")
    .delete()
    .eq("id", id)
    .eq("user_id", requireUserId(userId))
  if (error) throw error
}
