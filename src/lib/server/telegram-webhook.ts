/**
 * Telegram webhook processing — pure and dependency-injected so `node --test`
 * can drive every branch without SvelteKit env or a real Telegram/Supabase
 * backend (mirrors line-webhook.ts). The route
 * (`/api/telegram/webhook/+server.ts`) only wires real deps.
 *
 * Guarantees:
 *   - the X-Telegram-Bot-Api-Secret-Token header is checked before parsing
 *   - one malformed/failing update never fails the request: always 200
 *     (a 5xx makes Telegram redeliver and reprocess side effects)
 *   - unknown updates (edited messages, channel posts…) are skipped safely
 *   - logs use the `[telegram]` prefix; chat ids are masked; no secrets logged
 *
 * Flows:
 *   - `/start <code>` (deep link from Settings) or bare 6-digit text → link
 *   - `/start` plain → welcome + instructions
 *   - my_chat_member → kicked (user blocked the bot) → unlink
 */
import {
	extractLinkCode,
	isBotBlocked,
	chatIdFrom,
	maskChatId,
	type TelegramResult,
	type TelegramWebhookUpdate
} from './telegram-core.ts'

export type TelegramLinkOutcome =
  | { ok: true }
  | { ok: false; reason: 'code_invalid' | 'chat_in_use' | 'db_error' }

export interface TelegramPrefsRef {
  user_id: string
}

export interface TelegramWebhookDeps {
  /** True when TELEGRAM_WEBHOOK_SECRET is set (503 fast-fail when not). */
  secretConfigured: () => boolean
  /** Compare the incoming secret-token header against the configured secret. */
  verifySecret: (headerToken: string) => boolean
  /** sendMessage call (structured result, never throws). */
  sendMessage: (chatId: string, text: string) => Promise<TelegramResult>
  /** Resolve a 6-digit link code to its owner (null = invalid/expired). */
  getByTelegramCode: (code: string) => Promise<TelegramPrefsRef | null>
  /** Atomic link redemption (db/notification-preferences.ts). Never throws. */
  linkTelegramAccount: (userId: string, chatId: string, code: string) => Promise<TelegramLinkOutcome>
  /** Find the app user a chat id is linked to (block flow). */
  getByTelegramChatId: (chatId: string) => Promise<TelegramPrefsRef | null>
  /** Unlink by app user id. May throw — isolated per update. */
  unlinkTelegramAccount: (userId: string) => Promise<void>
}

export interface TelegramWebhookResponse {
  status: number
  json: Record<string, unknown>
}

function respond(status: number, json: Record<string, unknown>): TelegramWebhookResponse {
  return { status, json }
}

export async function handleTelegramWebhook(
  input: { body: string; secretHeader: string | null },
  deps: TelegramWebhookDeps
): Promise<TelegramWebhookResponse> {
  if (!deps.secretConfigured()) {
    console.error('[telegram] webhook rejected: TELEGRAM_WEBHOOK_SECRET not configured')
    return respond(503, { error: 'Telegram not configured' })
  }

  if (!input.secretHeader || !deps.verifySecret(input.secretHeader)) {
    console.warn('[telegram] secret-token verification failed')
    return respond(401, { error: 'Invalid secret token' })
  }

  let update: TelegramWebhookUpdate
  try {
    update = JSON.parse(input.body)
  } catch {
    return respond(400, { error: 'Invalid JSON' })
  }

  try {
    await processUpdate(update, deps)
  } catch (e: unknown) {
    // Always 200 after auth — a 5xx makes Telegram redeliver the update.
    const message = e instanceof Error ? e.message : String(e)
    console.error(`[telegram] update failed: ${message}`)
  }

  return respond(200, { ok: true })
}

async function processUpdate(
  update: TelegramWebhookUpdate,
  deps: TelegramWebhookDeps
): Promise<void> {
  // --- User blocked the bot → unlink (mirrors LINE unfollow). ---
  if (isBotBlocked(update)) {
    const chatId = chatIdFrom(update)
    if (!chatId) return
    const prefs = await deps.getByTelegramChatId(chatId)
    if (!prefs) return
    await deps.unlinkTelegramAccount(prefs.user_id)
    console.log(`[telegram] account unlinked user=${prefs.user_id} chat=${maskChatId(chatId)} (bot blocked)`)
    return
  }

  // --- Message flows (link code / welcome). ---
  const chatId = chatIdFrom(update)
  if (!update.message || !chatId) return
  const text = (update.message.text ?? '').trim()

  // Anything else (non-start commands, media, chatter) — skip safely.
  if (text.startsWith('/start') || /^\d{6}$/.test(text)) {
    const code = extractLinkCode(text)
    if (!code) {
      // Plain /start — status-aware: a linked chat gets a confirmation
      // (kills the #1 confusion: re-link attempts after success), an
      // unlinked chat gets precise instructions (same-device + expiry).
      const linked = await deps.getByTelegramChatId(chatId)
      if (linked) {
        await deps.sendMessage(
          chatId,
          '✅ This Telegram is already linked to your ValphaSignet account — alerts arrive here automatically.'
        )
        return
      }
      await deps.sendMessage(
        chatId,
        'Welcome to ValphaSignet Alerts! To link your account: open Settings in the app, tap "Link Telegram", then tap "Open Telegram" on the SAME device — the code is applied automatically and expires in 10 minutes.'
      )
      return
    }

    const prefs = await deps.getByTelegramCode(code)
    if (!prefs) {
      await deps.sendMessage(chatId, 'Invalid or expired code. Please generate a new one from Settings.')
      return
    }

    const result = await deps.linkTelegramAccount(prefs.user_id, chatId, code)
    if (result.ok) {
      console.log(`[telegram] account linked user=${prefs.user_id} chat=${maskChatId(chatId)}`)
      await deps.sendMessage(
        chatId,
        'Account linked successfully! You will now receive stock alerts via Telegram.'
      )
    } else if (result.reason === 'chat_in_use') {
      await deps.sendMessage(
        chatId,
        "This Telegram account is already linked to another ValphaSignet account. Unlink it from that account's Settings page first, then try again."
      )
    } else if (result.reason === 'code_invalid') {
      await deps.sendMessage(chatId, 'Invalid or expired code. Please generate a new one from Settings.')
    } else {
      await deps.sendMessage(chatId, 'Something went wrong linking your account. Please try again in a moment.')
    }
  }
}
