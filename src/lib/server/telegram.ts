/**
 * Telegram Bot API server helpers (SvelteKit side).
 *
 * All logic lives in `./telegram-core.ts` (pure, testable); this module only
 * binds it to the runtime env via `$env/dynamic/private` (mirrors line.ts):
 *   - isTelegramConfigured()                       — bot token present
 *   - isWebhookSecretConfigured()                  — webhook auth possible
 *   - verifyWebhookSecret(headerToken)             — constant-time compare
 *   - sendTelegramMessage(chatId, text)            — structured TelegramResult
 */
import { env } from '$env/dynamic/private';
import { timingSafeEqual } from 'node:crypto';
import {
	postTelegram,
	buildSendMessagePayload,
	maskChatId,
	type TelegramResult
} from './telegram-core';

export type { TelegramResult };
export { maskChatId } from './telegram-core';

/** Read env vars lazily — serverless functions may not have them at module load. */
function getBotToken(): string {
	return env.TELEGRAM_BOT_TOKEN || '';
}

function getWebhookSecret(): string {
	return env.TELEGRAM_WEBHOOK_SECRET || '';
}

export function isTelegramConfigured(): boolean {
	return !!getBotToken();
}

export function isWebhookSecretConfigured(): boolean {
	return !!getWebhookSecret();
}

/**
 * Compare the X-Telegram-Bot-Api-Secret-Token header against the configured
 * secret in constant time (the webhook is unauthenticated-by-design inbound).
 */
export function verifyWebhookSecret(headerToken: string): boolean {
	const secret = getWebhookSecret();
	if (!secret) return false;
	const a = Buffer.from(headerToken);
	const b = Buffer.from(secret);
	if (a.length !== b.length) return false;
	return timingSafeEqual(a, b);
}

/** Send a plain-text message to a chat. Structured result — never throws. */
export function sendTelegramMessage(chatId: string, text: string): Promise<TelegramResult> {
	return postTelegram(
		getBotToken(),
		'sendMessage',
		buildSendMessagePayload(chatId, text),
		'sendMessage',
		maskChatId(chatId)
	);
}
