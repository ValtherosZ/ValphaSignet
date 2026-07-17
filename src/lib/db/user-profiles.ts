// @ts-nocheck — supabase-js v2 type inference workaround (same as alert-rules.ts)
import { supabaseAdmin, requireUserId } from "./supabase-client"
import type { UserProfile, SubscriptionStatus } from "./types"

/**
 * Ensure a user_profiles row exists. Called during first interaction
 * to lazily create the profile with default 'free' status.
 */
export async function ensureUserProfile(userId: string): Promise<UserProfile> {
  const { data: existing, error: selErr } = await supabaseAdmin
    .from("user_profiles")
    .select("user_id,email,subscription_status")
    .eq("user_id", userId)
    .maybeSingle()
  if (selErr) throw selErr
  if (existing) return existing

  const { data, error } = await supabaseAdmin
    .from("user_profiles")
    .insert({ user_id: userId, email: "", subscription_status: "free" })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function getUserProfile(userId?: string): Promise<UserProfile | null> {
  const uid = requireUserId(userId)
  const { data, error } = await supabaseAdmin
    .from("user_profiles")
    .select("user_id,email,subscription_status")
    .eq("user_id", uid)
    .maybeSingle()
  if (error) throw error
  if (!data) return ensureUserProfile(uid)
  return data
}

export async function getSubscriptionStatus(userId?: string): Promise<SubscriptionStatus> {
  const profile = await getUserProfile(userId)
  return profile?.subscription_status ?? "free"
}
