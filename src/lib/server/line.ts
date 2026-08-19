import { createHmac, timingSafeEqual } from "node:crypto"
import { env } from '$env/dynamic/private';

/** Read env vars lazily — serverless functions may not have them at module load. */
function getSecret(): string {
  return env.LINE_CHANNEL_SECRET || ""
}

function getAccessToken(): string {
  return env.LINE_CHANNEL_ACCESS_TOKEN || ""
}

export function isLineConfigured(): boolean {
  return !!getAccessToken() && !!getSecret()
}

export interface LineTextMessage {
  type: "text"
  text: string
}

export type LineMessage = LineTextMessage

/**
 * Verify the X-Line-Signature header using HMAC-SHA256 with the channel secret.
 * LINE signs the raw request body (not headers).
 */
export function verifySignature(body: string, signature: string): boolean {
  const secret = getSecret()
  if (!secret || !signature) return false
  const hmac = createHmac("sha256", secret)
  hmac.update(body)
  const expected = hmac.digest("base64")
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(signature))
  } catch {
    return false
  }
}

/**
 * Send a push message to a specific LINE user (identified by lineUserId).
 * Uses the LINE Messaging API push endpoint.
 */
export async function sendPushMessage(
  lineUserId: string,
  messages: LineMessage[]
): Promise<{ ok?: true; error?: unknown }> {
  const token = getAccessToken()
  if (!token) {
    console.error("[line] CHANNEL_ACCESS_TOKEN not configured")
    return { error: "not configured" }
  }
  try {
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ to: lineUserId, messages }),
    })
    if (!res.ok) {
      const text = await res.text()
      console.error("[line] push failed:", res.status, text)
      return { error: `HTTP ${res.status}: ${text}` }
    }
    return { ok: true }
  } catch (e) {
    console.error("[line] push threw:", e)
    return { error: e }
  }
}

/** Convenience: send a single text message. */
export async function sendText(lineUserId: string, text: string) {
  return sendPushMessage(lineUserId, [{ type: "text", text }])
}

/** Reply to a webhook event using a reply token (free, no push quota used). */
export async function replyMessage(
  replyToken: string,
  messages: LineMessage[]
): Promise<void> {
  const token = getAccessToken()
  if (!token) return
  try {
    await fetch("https://api.line.me/v2/bot/message/reply", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ replyToken, messages }),
    })
  } catch (e) {
    console.error("[line] reply threw:", e)
  }
}
