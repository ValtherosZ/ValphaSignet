/**
 * LINE webhook processing — pure and dependency-injected so `node --test` can
 * drive every branch without SvelteKit env or a real LINE/Supabase backend.
 * The route (`/api/line/webhook/+server.ts`) only wires real deps.
 *
 * Guarantees:
 *   - signature is verified against the RAW body before JSON.parse
 *   - one malformed/failing event never fails the batch: every event is
 *     isolated in try/catch and the handler still returns 200 (a 500 would
 *     make LINE redeliver the whole batch and reprocess side effects)
 *   - unknown event types / non-text messages / missing source.userId /
 *     missing replyToken are skipped safely
 *   - logs use the `[line]` prefix; LINE ids are masked; no secrets logged
 */
import { maskLineId, type LineMessage, type LineResult } from './line-core.ts'

export type LinkOutcome =
  | { ok: true }
  | { ok: false; reason: 'code_invalid' | 'line_account_in_use' | 'db_error' }

/** Minimal prefs shape the webhook needs (avoids importing the db module). */
export interface PrefsRef {
  user_id: string
}

export interface LineWebhookDeps {
  /** True when LINE_CHANNEL_SECRET is set (503 fast-fail when not). */
  secretConfigured: () => boolean
  /** Constant-time HMAC check over the raw body. */
  verify: (body: string, signature: string) => boolean
  /** LINE reply call (structured result, never throws). */
  reply: (replyToken: string, messages: LineMessage[]) => Promise<LineResult>
  /** Resolve a 6-digit link code to its owner (null = invalid/expired). */
  getByLinkCode: (code: string) => Promise<PrefsRef | null>
  /** Atomic link redemption (see db/notification-preferences.ts). Never throws. */
  linkLineAccount: (userId: string, lineUserId: string, code: string) => Promise<LinkOutcome>
  /** Find the app user a LINE id is linked to (unfollow flow). */
  getByLineUserId: (lineUserId: string) => Promise<PrefsRef | null>
  /** Unlink by app user id. May throw — isolated per event. */
  unlinkLineAccount: (userId: string) => Promise<void>
}

export interface WebhookResponse {
  status: number
  json: Record<string, unknown>
}

interface LineEvent {
  type?: string
  replyToken?: string
  source?: { userId?: string }
  message?: { type?: string; text?: string }
}

function respond(status: number, json: Record<string, unknown>): WebhookResponse {
  return { status, json }
}

export async function handleLineWebhook(
  input: { body: string; signature: string },
  deps: LineWebhookDeps
): Promise<WebhookResponse> {
  if (!deps.secretConfigured()) {
    console.error('[line] webhook rejected: LINE_CHANNEL_SECRET not configured')
    return respond(503, { error: 'LINE not configured' })
  }

  if (!input.signature || !deps.verify(input.body, input.signature)) {
    console.warn('[line] signature verification failed')
    return respond(401, { error: 'Invalid signature' })
  }

  let payload: { events?: unknown[] }
  try {
    payload = JSON.parse(input.body)
  } catch {
    return respond(400, { error: 'Invalid JSON' })
  }

  const events = Array.isArray(payload.events) ? payload.events : []
  console.log(`[line] webhook received (${events.length} event${events.length === 1 ? '' : 's'})`)

  for (const ev of events) {
    try {
      await processEvent(ev as LineEvent, deps)
    } catch (e: unknown) {
      // One bad event must not fail the batch (500 → LINE redelivery loop).
      const type = (ev as LineEvent)?.type ?? 'unknown'
      const message = e instanceof Error ? e.message : String(e)
      console.error(`[line] event failed (type=${type}): ${message}`)
    }
  }

  return respond(200, { ok: true })
}

/** Reply when a replyToken exists; reply failures are logged inside line-core. */
async function replyText(
  deps: LineWebhookDeps,
  replyToken: string | undefined,
  text: string
): Promise<void> {
  if (!replyToken) return
  await deps.reply(replyToken, [{ type: 'text', text }])
}

async function processEvent(ev: LineEvent, deps: LineWebhookDeps): Promise<void> {
  const lineUserId = ev.source?.userId
  if (!lineUserId) return

  switch (ev.type) {
    case 'follow': {
      if (!ev.replyToken) {
        console.warn(`[line] follow without replyToken (${maskLineId(lineUserId)})`)
        return
      }
      await replyText(
        deps,
        ev.replyToken,
        'Welcome to ValphaSignet Alerts! Send your 6-digit verification code from the Settings page to link your account.'
      )
      return
    }

    case 'message': {
      if (ev.message?.type !== 'text') return
      const code = (ev.message.text ?? '').trim()
      if (!/^\d{6}$/.test(code)) return

      const prefs = await deps.getByLinkCode(code)
      if (!prefs) {
        await replyText(deps, ev.replyToken, 'Invalid or expired code. Please generate a new one from Settings.')
        return
      }

      const result = await deps.linkLineAccount(prefs.user_id, lineUserId, code)
      if (result.ok) {
        console.log(`[line] account linked user=${prefs.user_id} line=${maskLineId(lineUserId)}`)
        await replyText(
          deps,
          ev.replyToken,
          'Account linked successfully! You will now receive stock alerts via LINE.'
        )
      } else if (result.reason === 'line_account_in_use') {
        await replyText(
          deps,
          ev.replyToken,
          "This LINE account is already linked to another ValphaSignet account. Unlink it from that account's Settings page first, then try again."
        )
      } else if (result.reason === 'code_invalid') {
        await replyText(deps, ev.replyToken, 'Invalid or expired code. Please generate a new one from Settings.')
      } else {
        await replyText(deps, ev.replyToken, 'Something went wrong linking your account. Please try again in a moment.')
      }
      return
    }

    case 'unfollow': {
      const prefs = await deps.getByLineUserId(lineUserId)
      if (!prefs) return
      await deps.unlinkLineAccount(prefs.user_id)
      console.log(`[line] account unlinked user=${prefs.user_id} line=${maskLineId(lineUserId)}`)
      return
    }

    default:
      // Unknown/unhandled event types (postback, join, leave…) — skip safely.
      return
  }
}
