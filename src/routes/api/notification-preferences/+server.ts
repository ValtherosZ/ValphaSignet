import type { RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
	const { getPreferences } = await import('@/lib/db/notification-preferences');
	const prefs = await getPreferences(userId);
	return Response.json(prefs);
};

const updateSchema = z.object({
	line_enabled: z.boolean().optional(),
});

export const PUT: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
	const raw = await event.request.json();
	const body = updateSchema.parse(raw);
	const { updateLineEnabled } = await import('@/lib/db/notification-preferences');
	const prefs = await updateLineEnabled(userId, body.line_enabled ?? false);
	return Response.json(prefs);
};
