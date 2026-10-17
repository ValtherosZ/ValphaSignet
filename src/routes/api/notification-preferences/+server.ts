import type { RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const { getPreferences } = await import('@/lib/db/notification-preferences');
	const prefs = await getPreferences(userId);
	return Response.json(prefs);
};

const updateSchema = z.object({
	line_enabled: z.boolean().optional(),
	email_enabled: z.boolean().optional(),
	email_digest_enabled: z.boolean().optional(),
	telegram_enabled: z.boolean().optional(),
});

export const PUT: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const raw = await event.request.json();
	const body = updateSchema.parse(raw);

	const { updateLineEnabled, updateEmailPreferences, updateTelegramEnabled } = await import('@/lib/db/notification-preferences');

	// Apply line toggle if provided.
	if (body.line_enabled !== undefined) {
		await updateLineEnabled(userId, body.line_enabled);
	}

	// Apply telegram toggle if provided.
	if (body.telegram_enabled !== undefined) {
		await updateTelegramEnabled(userId, body.telegram_enabled);
	}

	// Apply email toggles if provided.
	const emailPatch: { email_enabled?: boolean; email_digest_enabled?: boolean } = {};
	if (body.email_enabled !== undefined) emailPatch.email_enabled = body.email_enabled;
	if (body.email_digest_enabled !== undefined) emailPatch.email_digest_enabled = body.email_digest_enabled;
	if (Object.keys(emailPatch).length > 0) {
		await updateEmailPreferences(userId, emailPatch);
	}

	// Return fresh state.
	const { getPreferences } = await import('@/lib/db/notification-preferences');
	const prefs = await getPreferences(userId);
	return Response.json(prefs);
};
