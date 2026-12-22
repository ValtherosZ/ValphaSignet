import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { supabaseAdmin } from '@/lib/db/supabase-client';
import { purgeWorkerUserData } from '$lib/server/worker';
import { cancelBeforeErasure } from '$lib/server/erasure-billing';
import { erasureTables } from '$lib/server/user-data-tables';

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
	const { data: profile, error: profileError } = (await supabaseAdmin
		.from('user_profiles')
		.select('stripe_subscription_id,subscription_status,email')
		.eq('user_id', userId)
		.maybeSingle()) as {
		data: { stripe_subscription_id?: string | null; email?: string | null } | null;
		error: { message: string } | null;
	};
	// A failed read must stop here: a null profile reads as "no subscription",
	// and a paying customer would be erased while still being billed.
	if (profileError) {
		console.error('[admin/delete-user] profile read failed:', profileError.message);
		return Response.json(
			{ error: 'The user’s account data could not be read, so nothing was deleted. Please try again.' },
			{ status: 503 }
		);
	}

	// 2. Stop future billing before data goes away — a hard gate, exactly as
	// in the self-service route. This route used to log a failed cancel and
	// carry on, erasing a customer whose subscription was still live.
	let stripeCancelled = false;
	if (profile?.stripe_subscription_id) {
		const { isStripeConfigured, getStripe } = await import('$lib/server/stripe');
		const gate = await cancelBeforeErasure(
			profile.stripe_subscription_id,
			isStripeConfigured() ? getStripe() : null,
			(message, err) => console.error('[admin/delete-user]', message, err ?? '')
		);
		if (!gate.ok) return Response.json({ error: gate.message }, { status: gate.status });
		stripeCancelled = gate.cancelled;
	}

	// 3. Supabase cascade (same table set as the self-service route).
	const deleted: Record<string, number> = {};
	const notErased: string[] = [];
	for (const table of erasureTables()) {
		const { error } = await supabaseAdmin.from(table).delete().eq('user_id', userId);
		if (!error) {
			deleted[table] = 1;
			continue;
		}
		if (error.code !== '42P01') {
			console.error(`[admin/delete-user] could not erase ${table}:`, error.message);
			notErased.push(table);
		}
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
	return Response.json({ ok: true, supabaseDeleted: deleted, notErased, workerPurged, stripeCancelled });
};
