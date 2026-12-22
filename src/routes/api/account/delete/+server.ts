import type { RequestHandler } from '@sveltejs/kit';
import { supabaseAdmin } from '@/lib/db/supabase-client';
import { purgeWorkerUserData } from '$lib/server/worker';

/**
 * `POST /api/account/delete` — PDPA s.36 right to erasure.
 * Body: `{ "confirm": "DELETE" }` (typed confirmation comes from the UI dialog).
 *
 * Order (see docs/PDPA/retention-schedule.md):
 *   1. Read profile (stripe ids) before rows vanish
 *   2. Cancel any live Stripe subscription (stop future billing first)
 *   3. Delete Supabase rows (all user-keyed tables; consent_log retained
 *      separately as legal proof — handled below)
 *   4. Purge D1 economic_alerts_sent via the gateway
 *   5. Delete the Clerk user LAST — on success the session dies with it
 *
 * Tolerates the lazy-profile case (Clerk account, zero Supabase rows).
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
	'user_notification_preferences',
	'user_profiles'
] as const;

export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const body = (await event.request.json().catch(() => null)) as { confirm?: string } | null;
	if (!body || body.confirm !== 'DELETE') {
		return Response.json({ error: 'confirmation required' }, { status: 400 });
	}

	// 1. Snapshot profile for billing ids (cast — supabase-js v2 type quirk).
	const { data: profile } = (await supabaseAdmin
		.from('user_profiles')
		.select('stripe_subscription_id,subscription_status')
		.eq('user_id', userId)
		.maybeSingle()) as { data: { stripe_subscription_id?: string | null } | null };

	// 2. Stop future billing BEFORE any data goes away. A failed cancellation
	// must abort the deletion: wiping the rows and the Clerk user while the
	// subscription stays live leaves a customer paying for an account they
	// can no longer sign into, with no id left to reconcile against.
	let stripeCancelled = false;
	if (profile?.stripe_subscription_id) {
		const { isStripeConfigured, getStripe } = await import('$lib/server/stripe');
		if (!isStripeConfigured()) {
			console.error('[account/delete] stripe not configured; refusing to delete a billed account');
			return Response.json(
				{ error: 'Your subscription could not be cancelled, so nothing was deleted. Please contact support.' },
				{ status: 503 }
			);
		}
		try {
			await getStripe().subscriptions.cancel(profile.stripe_subscription_id);
			stripeCancelled = true;
		} catch (e) {
			// A subscription Stripe no longer knows about has nothing left to
			// bill — treat it as already cancelled. Anything else is a hard stop.
			const code = (e as { code?: string } | null)?.code;
			if (code !== 'resource_missing') {
				console.error('[account/delete] stripe cancel failed:', e);
				return Response.json(
					{
						error: 'Your subscription could not be cancelled, so nothing was deleted. Please try again or contact support.'
					},
					{ status: 502 }
				);
			}
			stripeCancelled = true;
		}
	}

	// 3. Supabase cascade — order matters only for FK comfort; deletes are
	// independent (user_id-keyed), so failures are collected not fatal.
	const deleted: Record<string, number> = {};
	for (const table of DELETE_TABLES) {
		const { error } = await supabaseAdmin.from(table).delete().eq('user_id', userId);
		if (!error) deleted[table] = 1;
	}

	// 4. D1 purge (economic_alerts_sent) — best-effort.
	const workerPurged = await purgeWorkerUserData(userId);

	// 5. Clerk user delete — LAST, and fatal if it fails (session must die
	// with the account; otherwise a half-deleted user could re-login).
	try {
		const { clerkClient } = await import('svelte-clerk/server');
		await clerkClient.users.deleteUser(userId);
	} catch (e) {
		console.error('[account/delete] clerk delete failed:', e);
		return Response.json(
			{
				error: 'Clerk deletion failed — data removed, please contact support to finish account removal',
				supabaseDeleted: deleted,
				workerPurged
			},
			{ status: 500 }
		);
	}

	return Response.json({
		ok: true,
		supabaseDeleted: deleted,
		workerPurged,
		stripeCancelled,
		consentLogRetained: 'proof of consent kept 3y per docs/PDPA/retention-schedule.md'
	});
};
