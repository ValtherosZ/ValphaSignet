// @ts-nocheck — supabase-js v2 type inference workaround (same as alert-rules.ts)
import { supabaseAdmin, requireUserId } from "./supabase-client"
import type { UserNotificationPreferences } from "./types"

/**
 * Ensure a preferences row exists for the user (upsert with defaults).
 * Returns the row.
 */
export async function ensurePreferences(userId: string): Promise<UserNotificationPreferences> {
  const { data: existing, error: selErr } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id,line_enabled,line_user_id,line_linked_at,email_enabled,email_digest_enabled,pending_link_code,pending_link_expires")
    .eq("user_id", userId)
    .maybeSingle()
  if (selErr) throw selErr
  if (existing) return existing

  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .insert({ user_id: userId })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function getPreferences(userId?: string): Promise<UserNotificationPreferences | null> {
  const uid = requireUserId(userId)
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id,line_enabled,line_user_id,line_linked_at,email_enabled,email_digest_enabled,pending_link_code,pending_link_expires")
    .eq("user_id", uid)
    .maybeSingle()
  if (error) throw error
  if (!data) {
    return ensurePreferences(uid)
  }
  return data
}

export async function updateLineEnabled(userId: string, enabled: boolean): Promise<UserNotificationPreferences> {
  await ensurePreferences(userId)
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({ line_enabled: enabled })
    .eq("user_id", userId)
    .select()
    .single()
  if (error) throw error
  const { logConsent } = await import("./consent-log")
  await logConsent(userId, "line", enabled ? "grant" : "withdraw")
  return data
}

/**
 * Generate a 6-digit verification code and store it with a 10-minute expiry.
 * Returns the code.
 */
export async function generateLinkCode(userId: string): Promise<{ code: string; expires_at: string }> {
  await ensurePreferences(userId)
  const code = String(Math.floor(100000 + Math.random() * 900000))
  const expires_at = new Date(Date.now() + 10 * 60 * 1000).toISOString()
  const { error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({ pending_link_code: code, pending_link_expires: expires_at })
    .eq("user_id", userId)
  if (error) throw error
  return { code, expires_at }
}

export async function clearLinkCode(userId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({ pending_link_code: null, pending_link_expires: null })
    .eq("user_id", userId)
  if (error) throw error
}

/**
 * Look up a user by their pending link code.
 * Used by the LINE webhook to match incoming verification messages.
 */
export async function getByLinkCode(code: string): Promise<UserNotificationPreferences | null> {
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id,line_enabled,line_user_id,line_linked_at,email_enabled,email_digest_enabled")
    .eq("pending_link_code", code)
    .gt("pending_link_expires", new Date().toISOString())
    .maybeSingle()
  if (error) throw error
  return data
}

/**
 * Link a LINE userId to an app user. Called after successful code verification.
 */
export async function linkLineAccount(userId: string, lineUserId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({
      line_user_id: lineUserId,
      line_linked_at: new Date().toISOString(),
      pending_link_code: null,
      pending_link_expires: null,
    })
    .eq("user_id", userId)
  if (error) throw error
  const { logConsent } = await import("./consent-log")
  await logConsent(userId, "line", "grant")
}

/**
 * Unlink LINE account (user-initiated or unfollow event).
 */
export async function unlinkLineAccount(userId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({
      line_user_id: null,
      line_linked_at: null,
      line_enabled: false,
    })
    .eq("user_id", userId)
  if (error) throw error
  const { logConsent } = await import("./consent-log")
  await logConsent(userId, "line", "withdraw")
}

/**
 * Find user by their LINE userId. Used for unfollow events.
 */
export async function getByLineUserId(lineUserId: string): Promise<UserNotificationPreferences | null> {
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id,line_enabled,line_user_id,line_linked_at,email_enabled,email_digest_enabled")
    .eq("line_user_id", lineUserId)
    .maybeSingle()
  if (error) throw error
  return data
}

/**
 * Update email-related preference fields.
 * Accepts partial updates for email_enabled and/or email_digest_enabled.
 */
export async function updateEmailPreferences(
  userId: string,
  patch: { email_enabled?: boolean; email_digest_enabled?: boolean },
): Promise<UserNotificationPreferences> {
  await ensurePreferences(userId)
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update(patch)
    .eq("user_id", userId)
    .select()
    .single()
  if (error) throw error
  const { logConsent } = await import("./consent-log")
  if (typeof patch.email_enabled === "boolean") {
    await logConsent(userId, "email", patch.email_enabled ? "grant" : "withdraw")
  }
  if (typeof patch.email_digest_enabled === "boolean") {
    await logConsent(userId, "email_digest", patch.email_digest_enabled ? "grant" : "withdraw")
  }
  return data
}

/**
 * Return all users who opted into email notifications globally.
 */
export async function getEmailOptedInUserIds(): Promise<Set<string>> {
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id")
    .eq("email_enabled", true)
  if (error) throw error
  return new Set((data ?? []).map((r: { user_id: string }) => r.user_id))
}

/**
 * Return all users with LINE enabled + linked (line_user_id IS NOT NULL).
 */
export async function getLineLinkedUserMap(): Promise<Map<string, string>> {
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id,line_user_id")
    .eq("line_enabled", true)
    .not("line_user_id", "is", null)
  if (error) throw error
  const map = new Map<string, string>()
  for (const row of data ?? []) map.set(row.user_id, row.line_user_id)
  return map
}

/**
 * Return all users who opted into the daily digest email.
 * Used by the daily-digest cron.
 */
export async function getDigestSubscribers(): Promise<string[]> {
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id")
    .eq("email_digest_enabled", true)
  if (error) throw error
  return (data ?? []).map((r: { user_id: string }) => r.user_id)
}
