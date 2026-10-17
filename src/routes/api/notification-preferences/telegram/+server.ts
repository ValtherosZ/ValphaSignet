import type { RequestHandler } from '@sveltejs/kit';

/**
 * Telegram linking — 1-tap deep link:
 *   POST   → generate a 6-digit code + the t.me deep-link URL
 *   DELETE → unlink
 */
export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const { generateTelegramCode } = await import('@/lib/db/notification-preferences');
	const result = await generateTelegramCode(userId);

	const bot = import.meta.env.VITE_TELEGRAM_BOT || 'ValphaSignetBot';
	return Response.json({
		...result,
		url: `https://t.me/${bot}?start=${result.code}`
	});
};

/** DELETE — unlink Telegram. */
export const DELETE: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const { unlinkTelegramAccount } = await import('@/lib/db/notification-preferences');
	await unlinkTelegramAccount(userId);
	return Response.json({ ok: true });
};
