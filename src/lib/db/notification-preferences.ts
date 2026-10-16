// @ts-nocheck — supabase-js v2 type inference workaround (same as alert-rules.ts)
import { randomInt } from "node:crypto"
import { supabaseAdmin, requireUserId } from "./supabase-client"
import type { UserNotificationPreferences } from "./types"

/**
 * Ensure a preferences row exists for the user (upsert with defaults).
 * Returns the row.
 */
export async function ensurePreferences(userId: string): Promise<UserNotificationPreferences> {
  const { data: existing, error: selErr } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id,line_enabled,line_user_id,line_linked_at,email_enabled,email_digest_enabled,pending_link_code,pending_link_expires,whatsapp_enabled,whatsapp_phone,whatsapp_linked_at,whatsapp_pending_code,whatsapp_code_expires")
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
    .select("user_id,line_enabled,line_user_id,line_linked_at,email_enabled,email_digest_enabled,pending_link_code,pending_link_expires,whatsapp_enabled,whatsapp_phone,whatsapp_linked_at,whatsapp_pending_code,whatsapp_code_expires")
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
 * Generate a 6-digit verification code (CSPRNG) and store it with a
 * 10-minute expiry. Retries on a unique-index collision (migration 027)
 * so two users can never hold the same active code.
 */
export async function generateLinkCode(userId: string): Promise<{ code: string; expires_at: string }> {
  await ensurePreferences(userId)
  let lastError = null
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = String(randomInt(100000, 1000000))
    const expires_at = new Date(Date.now() + 10 * 60 * 1000).toISOString()
    const { error } = await supabaseAdmin
      .from("user_notification_preferences")
      .update({ pending_link_code: code, pending_link_expires: expires_at })
      .eq("user_id", userId)
    if (!error) return { code, expires_at }
    if (error.code !== "23505") throw error
    lastError = error
  }
  throw lastError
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
    .limit(1)
  if (error) throw error
  return data?.[0] ?? null
}

export type LinkResult =
  | { ok: true }
  | { ok: false; reason: "code_invalid" | "line_account_in_use" | "db_error" }

/**
 * Link a LINE userId to an app user, called after code verification.
 * Never throws — returns a structured result for the webhook.
 *
 * Safety (prevents linking LINE user A to app user B without authorization):
 *   1. Pre-check: if the LINE id is already linked to a DIFFERENT user,
 *      reject (`line_account_in_use`) instead of violating the unique index.
 *   2. Atomic redemption: the update is guarded by
 *      `pending_link_code = code AND pending_link_expires > now()`, so an
 *      expired, already-used, or racing code updates 0 rows → `code_invalid`.
 *      This kills the read-then-write TOCTOU of the old getByLinkCode flow.
 *   3. The partial unique index on line_user_id (migration 011) is the hard
 *      backstop for concurrent links → 23505 → `line_account_in_use`.
 */
export async function linkLineAccount(
  userId: string,
  lineUserId: string,
  code: string
): Promise<LinkResult> {
  const { data: owners, error: ownerErr } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id")
    .eq("line_user_id", lineUserId)
    .limit(2)
  if (ownerErr) {
    console.error("[line] linkLineAccount owner lookup failed:", ownerErr.message)
    return { ok: false, reason: "db_error" }
  }
  if ((owners ?? []).some((o: { user_id: string }) => o.user_id !== userId)) {
    return { ok: false, reason: "line_account_in_use" }
  }

  const now = new Date().toISOString()
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({
      line_user_id: lineUserId,
      line_linked_at: now,
      pending_link_code: null,
      pending_link_expires: null,
    })
    .eq("user_id", userId)
    .eq("pending_link_code", code)
    .gt("pending_link_expires", now)
    .select("user_id")
    .maybeSingle()
  if (error) {
    if (error.code === "23505") return { ok: false, reason: "line_account_in_use" }
    console.error("[line] linkLineAccount db error:", error.message)
    return { ok: false, reason: "db_error" }
  }
  if (!data) return { ok: false, reason: "code_invalid" }

  try {
    const { logConsent } = await import("./consent-log")
    await logConsent(userId, "line", "grant")
  } catch (e) {
    console.error("[line] consent log failed (link succeeded):", e?.message || e)
  }
  return { ok: true }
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
  try {
    const { logConsent } = await import("./consent-log")
    await logConsent(userId, "line", "withdraw")
  } catch (e) {
    console.error("[line] consent log failed (unlink succeeded):", e?.message || e)
  }
}

/**
 * Find user by their LINE userId. Used for unfollow events.
 */
export async function getByLineUserId(lineUserId: string): Promise<UserNotificationPreferences | null> {
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id,line_enabled,line_user_id,line_linked_at,email_enabled,email_digest_enabled")
    .eq("line_user_id", lineUserId)
    .limit(2)
  if (error) throw error
  return data?.[0] ?? null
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

// ─── WhatsApp (Meta Cloud API) — flow B: phone + code verified in-app ──

/** Toggle the global WhatsApp preference (delivery still requires a linked phone). */
export async function updateWhatsappEnabled(userId: string, enabled: boolean): Promise<UserNotificationPreferences> {
  await ensurePreferences(userId)
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({ whatsapp_enabled: enabled })
    .eq("user_id", userId)
    .select()
    .single()
  if (error) throw error
  const { logConsent } = await import("./consent-log")
  await logConsent(userId, "whatsapp", enabled ? "grant" : "withdraw")
  return data
}

/** Store a phone + 6-digit code (10-min expiry) after the code was SENT.
 *  Atomic single-use redemption happens in verifyWhatsappCode below. */
export async function storeWhatsappCode(
  userId: string,
  phone: string,
  code: string
): Promise<void> {
  const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString()
  const { error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({
      whatsapp_phone: phone,
      whatsapp_pending_code: code,
      whatsapp_code_expires: expires
    })
    .eq("user_id", userId)
  if (error) throw error
}

export async function clearWhatsappCode(userId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({ whatsapp_pending_code: null, whatsapp_code_expires: null })
    .eq("user_id", userId)
  if (error) throw error
}

export type WhatsappLinkResult =
  | { ok: true }
  | { ok: false; reason: "code_invalid" | "phone_in_use" | "db_error" }

/**
 * Verify the 6-digit WhatsApp code and link the phone — mirrors
 * linkLineAccount's safety model:
 *   1. Pre-check: a phone already linked to a DIFFERENT user rejects with
 *      `phone_in_use` instead of violating the unique index.
 *   2. Atomic redemption: the update is guarded by the code + expiry, so an
 *      expired, used, or racing code updates 0 rows → `code_invalid`.
 *   3. The partial unique index on whatsapp_phone (migration 029) is the
 *      hard backstop for concurrent links → 23505 → `phone_in_use`.
 */
export async function verifyWhatsappCode(
  userId: string,
  code: string
): Promise<WhatsappLinkResult> {
  // Resolve the pending phone for THIS user first — the pre-check below
  // compares against it (one extra read for a clean phone_in_use answer;
  // the unique index + 23505 handling remain the race backstop).
  const { data: mine, error: myErr } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("whatsapp_phone")
    .eq("user_id", userId)
    .maybeSingle()
  if (myErr) {
    console.error("[whatsapp] self lookup failed:", myErr.message)
    return { ok: false, reason: "db_error" }
  }
  const phone = mine?.whatsapp_phone ?? null
  if (phone) {
    const { data: owners, error: ownerErr } = await supabaseAdmin
      .from("user_notification_preferences")
      .select("user_id")
      .eq("whatsapp_phone", phone)
      .eq("whatsapp_linked_at", "not.is", null)
      .neq("user_id", userId)
      .limit(1)
    if (ownerErr) {
      console.error("[whatsapp] owner lookup failed:", ownerErr.message)
      return { ok: false, reason: "db_error" }
    }
    if ((owners ?? []).length > 0) return { ok: false, reason: "phone_in_use" }
  }

  const now = new Date().toISOString()
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({
      whatsapp_linked_at: now,
      whatsapp_enabled: true,
      whatsapp_pending_code: null,
      whatsapp_code_expires: null
    })
    .eq("user_id", userId)
    .eq("whatsapp_pending_code", code)
    .gt("whatsapp_code_expires", now)
    .select("user_id,whatsapp_phone")
    .maybeSingle()
  if (error) {
    if (error.code === "23505") return { ok: false, reason: "phone_in_use" }
    console.error("[whatsapp] verify db error:", error.message)
    return { ok: false, reason: "db_error" }
  }
  if (!data) return { ok: false, reason: "code_invalid" }

  try {
    const { logConsent } = await import("./consent-log")
    await logConsent(userId, "whatsapp", "grant")
  } catch (e) {
    console.error("[whatsapp] consent log failed (link succeeded):", e?.message || e)
  }
  return { ok: true }
}

/** Unlink WhatsApp (user-initiated). */
export async function unlinkWhatsappAccount(userId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({
      whatsapp_phone: null,
      whatsapp_linked_at: null,
      whatsapp_enabled: false,
      whatsapp_pending_code: null,
      whatsapp_code_expires: null
    })
    .eq("user_id", userId)
  if (error) throw error
  try {
    const { logConsent } = await import("./consent-log")
    await logConsent(userId, "whatsapp", "withdraw")
  } catch (e) {
    console.error("[whatsapp] consent log failed (unlink succeeded):", e?.message || e)
  }
}

/**
 * Map of user_id → verified WhatsApp phone (whatsapp_enabled + linked).
 * Used by the fundamentals cron pipeline (LINE sibling: getLineLinkedUserMap).
 */
export async function getWhatsappLinkedUserMap(): Promise<Map<string, string>> {
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id,whatsapp_phone")
    .eq("whatsapp_enabled", true)
    .not("whatsapp_phone", "is", null)
    .not("whatsapp_linked_at", "is", null)
  if (error) throw error
  const map = new Map<string, string>()
  for (const row of data ?? []) map.set(row.user_id, row.whatsapp_phone)
  return map
}
