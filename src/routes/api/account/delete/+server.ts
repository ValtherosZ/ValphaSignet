import type { RequestHandler } from '@sveltejs/kit';
import { supabaseAdmin } from '@/lib/db/supabase-client';
import { purgeWorkerUserData } from '$lib/server/worker';
import { cancelBeforeErasure } from '$lib/server/erasure-billing';
import { erasureTables } from '$lib/server/user-data-tables';

/**
 * `POST /api/account/delete` — PDPA s.36 right to erasure.
 * Body: `{ "confirm": "DELETE" }` (typed confirmation comes from the UI dialog).
 *
 * Order (see docs/PDPA/retention-schedule.md):
 *   1. Read profile (stripe ids) before rows vanish — a failed read stops here
 *   2. Cancel any live Stripe subscription (stop future billing first)
 *   3. Delete Supabase rows (all user-keyed tables; consent_log retained
 *      separately as legal proof — handled below)
 *   4. Purge D1 economic_alerts_sent via the gateway
 *   5. Delete the Clerk user LAST — on success the session dies with it
 *
 * Tolerates the lazy-profile case (Clerk account, zero Supabase rows).
 */
export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const body = (await event.request.json().catch(() => null)) as { confirm?: string } | null;
	if (!body || body.confirm !== 'DELETE') {
		return Response.json({ error: 'confirmation required' }, { status: 400 });
	}

	// 1. Snapshot profile for billing ids (cast — supabase-js v2 type quirk).
	const { data: profile, error: profileError } = (await supabaseAdmin
		.from('user_profiles')
		.select('stripe_subscription_id,subscription_status')
		.eq('user_id', userId)
		.maybeSingle()) as {
		data: { stripe_subscription_id?: string | null } | null;
		error: { message: string } | null;
	};
	// A failed read must stop here: a null profile reads as "no subscription",
	// and a paying customer would be erased while still being billed.
	if (profileError) {
		console.error('[account/delete] profile read failed:', profileError.message);
		return Response.json(
			{ error: 'Your account data could not be read, so nothing was deleted. Please try again.' },
			{ status: 503 }
		);
	}

	// 2. Stop future billing BEFORE any data goes away. A failed cancellation
	// aborts the deletion (see cancelBeforeErasure).
	let stripeCancelled = false;
	if (profile?.stripe_subscription_id) {
		const { isStripeConfigured, getStripe } = await import('$lib/server/stripe');
		const gate = await cancelBeforeErasure(
			profile.stripe_subscription_id,
			isStripeConfigured() ? getStripe() : null,
			(message, err) => console.error('[account/delete]', message, err ?? '')
		);
		if (!gate.ok) return Response.json({ error: gate.message }, { status: gate.status });
		stripeCancelled = gate.cancelled;
	}

	// 3. Supabase cascade — order matters only for FK comfort; deletes are
	// independent (user_id-keyed), so failures are collected not fatal. They
	// are reported, though: this step is not retryable once the Clerk user is
	// gone (step 5), so a table that could not be erased has to be finished
	// by hand. A table that does not exist yet holds nothing.
	const deleted: Record<string, number> = {};
	const notErased: string[] = [];
	for (const table of erasureTables()) {
		const { error } = await supabaseAdmin.from(table).delete().eq('user_id', userId);
		if (!error) {
			deleted[table] = 1;
			continue;
		}
		if (error.code !== '42P01') {
			console.error(`[account/delete] could not erase ${table}:`, error.message);
			notErased.push(table);
		}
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
		// Tables whose rows could not be erased (empty when complete).
		notErased,
		workerPurged,
		stripeCancelled,
		consentLogRetained: 'proof of consent kept 3y per docs/PDPA/retention-schedule.md'
	});
};
