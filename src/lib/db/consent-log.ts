// @ts-nocheck — supabase-js v2 type inference workaround (same as alert-rules.ts)
import { supabaseAdmin } from "./supabase-client"

/**
 * PDPA s.19 consent ledger — fire-and-forget. The controller must be able to
 * PROVE consent was given/withdrawn, so every channel toggle writes a row
 * here. Tolerates the table not existing yet (migration 023 applied by hand)
 * and any transient Supabase error — a failed audit row must never break the
 * user-facing toggle.
 *
 * A failure is LOGGED, though. supabase-js does not throw on a refused
 * insert — it returns `{ error }`, which used to go unread: every Telegram
 * consent row was rejected by the channel CHECK constraint (widened in
 * migration 035) and no one could tell.
 */
export async function logConsent(
  userId: string,
  channel: "email" | "email_digest" | "line" | "terms" | "telegram",
  action: "grant" | "withdraw"
): Promise<void> {
  try {
    const { error } = await supabaseAdmin.from("consent_log").insert({ user_id: userId, channel, action })
    if (error) {
      console.error(`[consent] NOT recorded: ${channel} ${action} (${userId})`, error.code, error.message)
    }
  } catch (e) {
    console.error(`[consent] NOT recorded: ${channel} ${action} (${userId})`, e)
  }
}
