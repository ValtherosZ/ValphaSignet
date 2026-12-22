// @ts-nocheck — supabase-js v2 type inference workaround (same as alert-rules.ts)
import { randomInt } from "node:crypto"
import { supabaseAdmin, requireUserId } from "./supabase-client"
import type { UserNotificationPreferences } from "./types"

/**
 * Ensure a preferences row exists for the user (upsert with defaults).
 * Returns the row.
 */
export async function ensurePreferences(userId: string): Promise<UserNotificationPreferences> {
  const select = () => supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id,line_enabled,line_user_id,line_linked_at,email_enabled,email_digest_enabled,pending_link_code,pending_link_expires,telegram_enabled,telegram_chat_id,telegram_linked_at")
    .eq("user_id", userId)
    .maybeSingle()
  const { data: existing, error: selErr } = await select()
  if (selErr) throw selErr
  if (existing) return existing

  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .insert({ user_id: userId })
    .select()
    .single()
  if (!error) return data
  // Two first-time calls can race here (a double-click on "generate code",
  // or the LINE and Telegram buttons at once): both selects miss and the
  // second insert hits the user_id primary key. The row the winner wrote is
  // the right one — return it instead of failing the request.
  if (error.code !== "23505") throw error
  const { data: winner, error: reErr } = await select()
  if (reErr) throw reErr
  if (!winner) throw error
  return winner
}

export async function getPreferences(userId?: string): Promise<UserNotificationPreferences | null> {
  const uid = requireUserId(userId)
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id,line_enabled,line_user_id,line_linked_at,email_enabled,email_digest_enabled,pending_link_code,pending_link_expires,telegram_enabled,telegram_chat_id,telegram_linked_at")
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

// ─── Telegram Bot — 1-tap deep-link (t.me/<bot>?start=<code>) ──────────

/** Toggle the global Telegram preference (delivery still requires a linked chat). */
export async function updateTelegramEnabled(userId: string, enabled: boolean): Promise<UserNotificationPreferences> {
  await ensurePreferences(userId)
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({ telegram_enabled: enabled })
    .eq("user_id", userId)
    .select()
    .single()
  if (error) throw error
  const { logConsent } = await import("./consent-log")
  await logConsent(userId, "telegram", enabled ? "grant" : "withdraw")
  return data
}

/**
 * Generate a 6-digit verification code (CSPRNG, 10-min expiry) for the
 * t.me deep link. Mirrors generateLinkCode — retry on unique collisions.
 */
export async function generateTelegramCode(userId: string): Promise<{ code: string; expires_at: string }> {
  await ensurePreferences(userId)
  let lastError: unknown = null
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = String(randomInt(100000, 1000000))
    const expires_at = new Date(Date.now() + 10 * 60 * 1000).toISOString()
    const { error } = await supabaseAdmin
      .from("user_notification_preferences")
      .update({ telegram_pending_code: code, telegram_code_expires: expires_at })
      .eq("user_id", userId)
    if (!error) return { code, expires_at }
    if (error.code !== "23505") throw error
    lastError = error
  }
  throw lastError
}

/** Resolve a pending Telegram code to its owner (null = invalid/expired). */
export async function getByTelegramCode(code: string): Promise<UserNotificationPreferences | null> {
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id,telegram_enabled,telegram_chat_id,telegram_linked_at")
    .eq("telegram_pending_code", code)
    .gt("telegram_code_expires", new Date().toISOString())
    .limit(1)
  if (error) throw error
  return data?.[0] ?? null
}

export type TelegramLinkResult =
  | { ok: true }
  | { ok: false; reason: "code_invalid" | "chat_in_use" | "db_error" }

/**
 * Link a Telegram chat id to an app user — mirrors linkLineAccount's safety
 * model: owner pre-check (chat_in_use), atomic guarded redemption (the
 * update only lands while the code matches and is unexpired), and the
 * partial unique index on telegram_chat_id (migration 030) as the hard
 * backstop for concurrent links → 23505 → chat_in_use.
 */
export async function linkTelegramAccount(
  userId: string,
  chatId: string,
  code: string
): Promise<TelegramLinkResult> {
  const { data: owners, error: ownerErr } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id")
    .eq("telegram_chat_id", chatId)
    .limit(2)
  if (ownerErr) {
    console.error("[telegram] linkTelegramAccount owner lookup failed:", ownerErr.message)
    return { ok: false, reason: "db_error" }
  }
  if ((owners ?? []).some((o: { user_id: string }) => o.user_id !== userId)) {
    return { ok: false, reason: "chat_in_use" }
  }

  const now = new Date().toISOString()
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({
      telegram_chat_id: chatId,
      telegram_linked_at: now,
      telegram_enabled: true,
      telegram_pending_code: null,
      telegram_code_expires: null
    })
    .eq("user_id", userId)
    .eq("telegram_pending_code", code)
    .gt("telegram_code_expires", now)
    .select("user_id")
    .maybeSingle()
  if (error) {
    if (error.code === "23505") return { ok: false, reason: "chat_in_use" }
    console.error("[telegram] linkTelegramAccount db error:", error.message)
    return { ok: false, reason: "db_error" }
  }
  if (!data) return { ok: false, reason: "code_invalid" }

  try {
    const { logConsent } = await import("./consent-log")
    await logConsent(userId, "telegram", "grant")
  } catch (e) {
    console.error("[telegram] consent log failed (link succeeded):", e?.message || e)
  }
  return { ok: true }
}

/** Unlink Telegram (user-initiated or bot-blocked). */
export async function unlinkTelegramAccount(userId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("user_notification_preferences")
    .update({
      telegram_chat_id: null,
      telegram_linked_at: null,
      telegram_enabled: false,
      telegram_pending_code: null,
      telegram_code_expires: null
    })
    .eq("user_id", userId)
  if (error) throw error
  try {
    const { logConsent } = await import("./consent-log")
    await logConsent(userId, "telegram", "withdraw")
  } catch (e) {
    console.error("[telegram] consent log failed (unlink succeeded):", e?.message || e)
  }
}

/** Find a user by Telegram chat id (bot-block flow). */
export async function getByTelegramChatId(chatId: string): Promise<UserNotificationPreferences | null> {
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id,telegram_enabled,telegram_chat_id,telegram_linked_at")
    .eq("telegram_chat_id", chatId)
    .limit(2)
  if (error) throw error
  return data?.[0] ?? null
}

/**
 * Map of user_id → Telegram chat id (telegram_enabled + linked).
 * Used by the fundamentals cron pipeline (LINE sibling: getLineLinkedUserMap).
 */
export async function getTelegramLinkedUserMap(): Promise<Map<string, string>> {
  const { data, error } = await supabaseAdmin
    .from("user_notification_preferences")
    .select("user_id,telegram_chat_id")
    .eq("telegram_enabled", true)
    .not("telegram_chat_id", "is", null)
  if (error) throw error
  const map = new Map<string, string>()
  for (const row of data ?? []) map.set(row.user_id, row.telegram_chat_id)
  return map
}
