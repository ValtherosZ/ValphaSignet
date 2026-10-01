/**
 * Pure LINE Messaging API core — no `$env`/SvelteKit imports so it stays
 * loadable by `node --test`. Env lookups live in `./line.ts` (thin wrappers).
 *
 * Logging contract: everything uses the `[line]` prefix, LINE user ids are
 * masked via `maskLineId`, and the channel access token / channel secret are
 * NEVER included in logs or returned details.
 */
import { createHmac, timingSafeEqual } from "node:crypto"

export interface LineTextMessage {
  type: "text"
  text: string
}

export type LineMessage = LineTextMessage

/** Failure category, so callers can distinguish config vs API vs network. */
export type LineFailureCategory =
  | "config" // token/secret not set on our side
  | "auth" // 401/403 from LINE (bad or expired token)
  | "bad_request" // 400 from LINE (malformed payload, invalid reply token…)
  | "rate_limit" // 429 from LINE
  | "upstream" // 5xx from LINE
  | "network" // fetch threw / timed out

export type LineResult =
  | { ok: true }
  | { ok: false; category: LineFailureCategory; status?: number; detail?: string }

/** Mask a LINE user id for logs: `U1234abcd…` (PDPA log hygiene). */
export function maskLineId(lineUserId: string): string {
  return `${String(lineUserId).slice(0, 8)}…`
}

/** Truncate a response body snippet so error logs stay bounded. */
function snippet(text: string, max = 200): string {
  const t = text.replace(/\s+/g, " ").trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

/**
 * Verify the X-Line-Signature header: HMAC-SHA256(channel secret, raw body),
 * base64-encoded, compared in constant time. LINE signs the raw request body
 * (not headers), so callers MUST pass the unparsed body string.
 */
export function verifyLineSignature(body: string, signature: string, secret: string): boolean {
  if (!secret || !signature) return false
  const expected = createHmac("sha256", secret).update(body).digest("base64")
  const a = Buffer.from(expected)
  const b = Buffer.from(signature)
  // timingSafeEqual throws on length mismatch — a malformed signature must
  // read as "invalid", never as a 500.
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function categorize(status: number): LineFailureCategory {
  if (status === 400) return "bad_request"
  if (status === 401 || status === 403) return "auth"
  if (status === 429) return "rate_limit"
  return "upstream"
}

/**
 * Shared POST to the LINE Messaging API with structured results.
 * - 8s timeout (bounded — crons must not hang on a stuck upstream)
 * - response body captured as a bounded snippet
 * - token never logged
 */
async function callLineApi(
  url: string,
  token: string,
  payload: unknown,
  failureLabel: string,
  maskTarget?: string
): Promise<LineResult> {
  if (!token) {
    console.error(`[line] ${failureLabel} failed: LINE_CHANNEL_ACCESS_TOKEN not configured`)
    return { ok: false, category: "config" }
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8_000),
    })
    if (!res.ok) {
      const bodyText = snippet(await res.text().catch(() => ""))
      const target = maskTarget ? ` to ${maskLineId(maskTarget)}` : ""
      console.error(`[line] ${failureLabel} failed${target}: HTTP ${res.status} ${bodyText}`)
      return { ok: false, category: categorize(res.status), status: res.status, detail: bodyText }
    }
    return { ok: true }
  } catch (e: unknown) {
    const message = e instanceof Error ? `${e.name}: ${e.message}` : String(e)
    const target = maskTarget ? ` to ${maskLineId(maskTarget)}` : ""
    console.error(`[line] ${failureLabel} failed${target}: network ${snippet(message)}`)
    return { ok: false, category: "network", detail: snippet(message) }
  }
}

/** Reply to a webhook event using its reply token (free — no push quota). */
export function replyToLine(token: string, replyToken: string, messages: LineMessage[]): Promise<LineResult> {
  return callLineApi("https://api.line.me/v2/bot/message/reply", token, { replyToken, messages }, "reply")
}

/** Push messages to a specific LINE user (uses the monthly push quota). */
export function pushToLine(
  token: string,
  lineUserId: string,
  messages: LineMessage[]
): Promise<LineResult> {
  return callLineApi(
    "https://api.line.me/v2/bot/message/push",
    token,
    { to: lineUserId, messages },
    "push",
    lineUserId
  )
}
