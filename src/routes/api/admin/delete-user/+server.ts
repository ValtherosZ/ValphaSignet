import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { supabaseAdmin } from '@/lib/db/supabase-client';
import { purgeWorkerUserData } from '$lib/server/worker';

/**
 * `POST /api/admin/delete-user` — owner-only PDPA erasure of ANOTHER user,
 * from the /ops "Users & plans" card. Same cascade as the self-service
 * /api/account/delete (Stripe cancel → Supabase wipe → D1 purge → Clerk
 * delete LAST), with two extra rails:
 *   - caller must be in ADMIN_USER_IDS (the ops page + this route both gate)
 *   - the admin may never delete their own account from here (use Settings —
 *     deleting the owner from the ops card would strand the app's admin)
 * Body: `{ "userId": "user_...", "confirm": "DELETE" }`.
 */
const DELETE_TABLES = [
	'assets',
	'closed_trades',
	'wallet_settings',
	'balance_entries',
	'trade_journal',
	'watchlist',
	'alert_rules',
	'strategies',
	'rsi_cache',
	'notifications',
	'ai_usage_daily',
	'ai_user_usage',
	'ai_rate_windows',
	'email_logs',
	'line_logs',
	'user_notification_preferences',
	'user_profiles'
] as const;

export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const callerId = await getAuthUserId(event);
	if (!callerId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const admins = (env.ADMIN_USER_IDS || '')
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
	if (!admins.includes(callerId)) return Response.json({ error: 'forbidden' }, { status: 403 });

	const body = (await event.request.json().catch(() => null)) as
		| { userId?: string; confirm?: string }
		| null;
	if (!body?.userId || !body.userId.startsWith('user_')) {
		return Response.json({ error: 'userId required' }, { status: 400 });
	}
	if (body.confirm !== 'DELETE') {
		return Response.json({ error: 'confirmation required' }, { status: 400 });
	}
	if (body.userId === callerId) {
		return Response.json(
			{ error: 'refusing to delete the admin account from ops — use Settings' },
			{ status: 400 }
		);
	}
	const userId = body.userId;

	// 1. Snapshot profile for billing ids.
	const { data: profile } = (await supabaseAdmin
		.from('user_profiles')
		.select('stripe_subscription_id,subscription_status,email')
		.eq('user_id', userId)
		.maybeSingle()) as {
		data: { stripe_subscription_id?: string | null; email?: string | null } | null;
	} | null;

	// 2. Stop future billing before data goes away.
	let stripeCancelled = false;
	if (profile?.stripe_subscription_id) {
		try {
			const { isStripeConfigured, getStripe } = await import('$lib/server/stripe');
			if (isStripeConfigured()) {
				await getStripe().subscriptions.cancel(profile.stripe_subscription_id);
				stripeCancelled = true;
			}
		} catch (e) {
			console.error('[admin/delete-user] stripe cancel failed:', e);
		}
	}

	// 3. Supabase cascade (same table set as self-service + line_logs).
	const deleted: Record<string, number> = {};
	for (const table of DELETE_TABLES) {
		const { error } = await supabaseAdmin.from(table).delete().eq('user_id', userId);
		if (!error) deleted[table] = 1;
	}

	// 4. D1 purge — best-effort.
	const workerPurged = await purgeWorkerUserData(userId);

	// 5. Clerk user delete — LAST, fatal if it fails.
	try {
		const { clerkClient } = await import('svelte-clerk/server');
		await clerkClient.users.deleteUser(userId);
	} catch (e) {
		console.error('[admin/delete-user] clerk delete failed:', e);
		return Response.json(
			{ error: 'Clerk deletion failed — data removed, account remains', supabaseDeleted: deleted, workerPurged },
			{ status: 500 }
		);
	}

	console.log(`[admin/delete-user] ${userId} erased by ${callerId} (stripeCancelled=${stripeCancelled})`);
	return Response.json({ ok: true, supabaseDeleted: deleted, workerPurged, stripeCancelled });
};
