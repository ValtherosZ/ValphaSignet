// @ts-nocheck — supabase-js v2 type inference workaround (same as alert-rules.ts)
import { supabaseAdmin } from "./supabase-client"

/**
 * PDPA s.19 consent ledger — fire-and-forget. The controller must be able to
 * PROVE consent was given/withdrawn, so every channel toggle writes a row
 * here. Tolerates the table not existing yet (migration 023 applied by hand)
 * and any transient Supabase error — a failed audit row must never break the
 * user-facing toggle.
 */
export async function logConsent(
  userId: string,
  channel: "email" | "email_digest" | "line" | "terms",
  action: "grant" | "withdraw"
): Promise<void> {
  try {
    await supabaseAdmin.from("consent_log").insert({ user_id: userId, channel, action })
  } catch {
    // best-effort by design
  }
}
