// @ts-nocheck — supabase-js v2 type inference workaround (same as alert-rules.ts)
import { supabaseAdmin, requireUserId } from "./supabase-client"
import type { UserProfile, SubscriptionStatus } from "./types"

/**
 * Ensure a user_profiles row exists. Called during first interaction
 * to lazily create the profile with default 'free' status. When the
 * caller knows the Clerk email, it is stored — the email column is the
 * only handle admin grants/lookups have (see the 018/019 reconciliation
 * notes: it used to be inserted as "" and never updated, which is exactly
 * why email-keyed grants silently matched zero rows).
 */
export async function ensureUserProfile(userId: string, email = ""): Promise<UserProfile> {
  const { data: existing, error: selErr } = await supabaseAdmin
    .from("user_profiles")
    .select("user_id,email,subscription_status")
    .eq("user_id", userId)
    .maybeSingle()
  if (selErr) throw selErr
  if (existing) {
    // Backfill a previously-empty cached email (best-effort, non-fatal).
    if (email && !existing.email) {
      await supabaseAdmin
        .from("user_profiles")
        .update({ email })
        .eq("user_id", userId)
        .then(() => {}, () => {})
      existing.email = email
    }
    return existing
  }

  const { data, error } = await supabaseAdmin
    .from("user_profiles")
    .insert({ user_id: userId, email, subscription_status: "free" })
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

/**
 * Keep the cached `email` column in sync with Clerk. Called from the
 * subscription read paths (BFF + gateway) with a Clerk-API-derived email.
 * No-op when the email is already current — safe to call on every read.
 */
export async function syncProfileEmail(userId: string, email?: string | null): Promise<void> {
  if (!email) return
  const { data, error } = await supabaseAdmin
    .from("user_profiles")
    .select("email")
    .eq("user_id", userId)
    .maybeSingle()
  if (error || !data || data.email === email) return
  await supabaseAdmin
    .from("user_profiles")
    .update({ email })
    .eq("user_id", userId)
    .then(() => {}, () => {})
}
