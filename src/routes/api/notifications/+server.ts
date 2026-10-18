import type { RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';

const insertNotificationSchema = z.object({
	type: z.string().max(50).default('smart'),
	symbol: z.string().max(20).default(''),
	title: z.string().max(500).default(''),
	message: z.string().max(2000).default(''),
	ai_analysis: z.string().max(5000).nullable().optional(),
	severity: z.enum(['info', 'warning', 'critical']).default('info'),
	action_url: z.string().max(500).nullable().optional(),
});

const updateNotificationSchema = z.object({
	id: z.string().optional(),
	markAllRead: z.boolean().optional(),
});

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const unreadOnly = event.url.searchParams.get('unread') === 'true';
	const { getUnreadNotifications, getAllNotifications } = await import('@/lib/db/alert-rules');
	const data = unreadOnly ? await getUnreadNotifications(20, userId) : await getAllNotifications(50, userId);
	return Response.json(data);
};

export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const raw = await event.request.json();
	const body = insertNotificationSchema.parse(raw);
	// Use createNotification (respects `type` field) instead of
	// insertSmartNotification (hardcodes type='smart_alert'). This ensures
	// big_move notifications get type='big_move' so NotificationWatcher can
	// skip them (avoiding duplicate toasts with BigMoveWatcher).
	const { createNotification } = await import('@/lib/db/alert-rules');

	// Big-move dedupe — the `big_move_dedupe` ledger is the single authority
	// (it survives "clear read" row deletion: the marker lives outside the
	// notifications table, so an old move can never resurrect same-day).
	// Claim atomically: not claimed → someone (this device earlier, another
	// device, or the cron) already alerted this user+symbol today → skip.
	if (body.type === 'big_move' && body.symbol) {
		const { claimBigMoves } = await import('@/lib/db/alert-rules');
		const claimed = await claimBigMoves([{ userId, symbol: body.symbol }]).catch((err) => {
			console.error('[big-move] dedupe claim failed', err);
			return null;
		});
		// Fail closed — without the ledger we can't prove the move is new.
		if (claimed === null) {
			return Response.json({ error: 'dedupe check failed' }, { status: 500 });
		}
		if (claimed.size === 0) {
			return Response.json({ deduped: true });
		}
	}

	const notification = await createNotification(
		{
			symbol: body.symbol.toUpperCase(),
			title: body.title,
			message: body.message,
			metric: 'price',
			type: body.type,
			severity: body.severity,
			action_url: body.action_url || null,
		},
		userId,
	);
	return Response.json(notification);
};

export const PUT: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const raw = await event.request.json();
	const body = updateNotificationSchema.parse(raw);
	if (body.markAllRead) {
		const { markAllNotificationsRead } = await import('@/lib/db/alert-rules');
		await markAllNotificationsRead(userId);
		return Response.json({ ok: true });
	}
	if (body.id) {
		const { markNotificationRead } = await import('@/lib/db/alert-rules');
		await markNotificationRead(body.id, userId);
		return Response.json({ ok: true });
	}
	return Response.json({ error: 'id or markAllRead required' }, { status: 400 });
};

/**
 * `DELETE /api/notifications?id=<uuid>` — hover-dismiss one row.
 * `DELETE /api/notifications?read=all` — bulk clear every READ row.
 * Both user-scoped; unread rows are never bulk-deleted (only the single-id
 * path may remove an unread row, always an explicit user action).
 */
export const DELETE: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const { deleteNotification, deleteReadNotifications } = await import('@/lib/db/alert-rules');

	if (event.url.searchParams.get('read') === 'all') {
		await deleteReadNotifications(userId);
		return Response.json({ ok: true, cleared: 'read' });
	}
	const id = event.url.searchParams.get('id');
	if (id) {
		await deleteNotification(id, userId);
		return Response.json({ ok: true });
	}
	return Response.json({ error: 'id or read=all required' }, { status: 400 });
};
