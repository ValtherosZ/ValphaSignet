/**
 * LINE Messaging API server helpers (SvelteKit side).
 *
 * All logic lives in `./line-core.ts` (pure, testable); this module only
 * binds it to the runtime env via `$env/dynamic/private` and re-exports the
 * same public API previous callers used:
 *   - verifySignature(body, signature)          — webhook HMAC check
 *   - sendPushMessage(lineUserId, messages)     — structured LineResult
 *   - sendText(lineUserId, text)                — convenience wrapper
 *   - replyMessage(replyToken, messages)        — structured LineResult (was void)
 */
import { env } from '$env/dynamic/private';
import {
	verifyLineSignature,
	replyToLine,
	pushToLine,
	type LineMessage,
	type LineTextMessage,
	type LineResult
} from './line-core';

export type { LineMessage, LineTextMessage, LineResult };

/** Read env vars lazily — serverless functions may not have them at module load. */
function getSecret(): string {
  return env.LINE_CHANNEL_SECRET || ''
}

function getAccessToken(): string {
  return env.LINE_CHANNEL_ACCESS_TOKEN || ''
}

export function isLineConfigured(): boolean {
  return !!getAccessToken() && !!getSecret()
}

/** Webhook signature verification needs the channel secret specifically. */
export function hasLineSecret(): boolean {
  return !!getSecret()
}

/**
 * Verify the X-Line-Signature header using HMAC-SHA256 with the channel secret.
 * LINE signs the raw request body (not headers) — pass the unparsed body string.
 */
export function verifySignature(body: string, signature: string): boolean {
  return verifyLineSignature(body, signature, getSecret())
}

/**
 * Send a push message to a specific LINE user (identified by lineUserId).
 * Returns a structured result: config / auth / bad_request / rate_limit /
 * upstream / network failures are logged with the `[line]` prefix and carry
 * an HTTP status — the token is never logged or returned.
 */
export async function sendPushMessage(
  lineUserId: string,
  messages: LineMessage[]
): Promise<LineResult> {
  return pushToLine(getAccessToken(), lineUserId, messages)
}

/** Convenience: send a single text message. */
export async function sendText(lineUserId: string, text: string): Promise<LineResult> {
  return sendPushMessage(lineUserId, [{ type: "text", text }])
}

/**
 * Reply to a webhook event using a reply token (free, no push quota used).
 * HTTP errors are captured and logged (`[line] reply failed: HTTP …`) —
 * never silently ignored — and the structured result is returned so callers
 * can react. Always safe to await: never throws.
 */
export async function replyMessage(
  replyToken: string,
  messages: LineMessage[]
): Promise<LineResult> {
  return replyToLine(getAccessToken(), replyToken, messages)
}
