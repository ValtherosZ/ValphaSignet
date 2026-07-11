import type { RequestHandler } from '@sveltejs/kit';

/** POST — generate a 6-digit verification code for LINE account linking. */
export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
	const { generateLinkCode } = await import('@/lib/db/notification-preferences');
	const result = await generateLinkCode(userId);
	return Response.json(result);
};

/** DELETE — unlink LINE account. */
export const DELETE: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
	const { unlinkLineAccount } = await import('@/lib/db/notification-preferences');
	await unlinkLineAccount(userId);
	return Response.json({ ok: true });
};
