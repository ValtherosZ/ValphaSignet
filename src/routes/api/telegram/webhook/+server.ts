import type { RequestHandler } from '@sveltejs/kit';

/**
 * Telegram Bot webhook endpoint.
 *
 * SECURITY: no Clerk auth — Telegram echoes the secret_token configured on
 * setWebhook as the `X-Telegram-Bot-Api-Secret-Token` header (compared in
 * constant time). Only Telegram's servers can pass. All logic lives in
 * `@/lib/server/telegram-webhook` (unit-tested with injected deps); this
 * adapter only wires the real implementations.
 *
 * Supported updates:
 *   - /start <code> (deep link from Settings) or bare 6-digit code → link
 *   - /start plain                                  → welcome + instructions
 *   - my_chat_member → kicked (user blocked the bot) → unlink
 */
export const POST: RequestHandler = async (event) => {
	const { handleTelegramWebhook } = await import('@/lib/server/telegram-webhook');
	const {
		isWebhookSecretConfigured,
		verifyWebhookSecret,
		sendTelegramMessage
	} = await import('@/lib/server/telegram');
	const {
		getByTelegramCode,
		linkTelegramAccount,
		getByTelegramChatId,
		unlinkTelegramAccount
	} = await import('@/lib/db/notification-preferences');

	const body = await event.request.text();
	const secretHeader = event.request.headers.get('x-telegram-bot-api-secret-token') || '';

	const result = await handleTelegramWebhook(
		{ body, secretHeader },
		{
			secretConfigured: isWebhookSecretConfigured,
			verifySecret: verifyWebhookSecret,
			sendMessage: sendTelegramMessage,
			getByTelegramCode,
			linkTelegramAccount,
			getByTelegramChatId,
			unlinkTelegramAccount
		}
	);

	return Response.json(result.json, { status: result.status });
};
