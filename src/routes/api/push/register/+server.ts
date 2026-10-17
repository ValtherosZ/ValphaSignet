import type { RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';

/**
 * Device push registration (W3C Web Push / VAPID).
 *   POST   { endpoint, keys: { p256dh, auth }, platform } — upsert (authed user)
 *   DELETE { endpoint }                                    — unregister (this device)
 *
 * Rides on the in-app channel: rules with `in_app` also push here. Max 5
 * devices per user (oldest evicted) — a sane cap against subscription rot.
 */
const registerSchema = z
	.object({
		endpoint: z.string().min(10).max(2048),
		/** Web-push only (W3C subscription keys). Absent for android-native FCM tokens. */
		keys: z
			.object({
				p256dh: z.string().min(1).max(512),
				auth: z.string().min(1).max(512)
			})
			.optional(),
		platform: z.enum(['web', 'ios-pwa', 'android-web', 'android-native']).default('web')
	})
	.refine((v) => v.platform === 'android-native' || !!v.keys, {
		message: 'keys required for web-push subscriptions'
	});

const unregisterSchema = z.object({ endpoint: z.string().min(10).max(2048) });

const MAX_DEVICES = 5;

export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const parsed = registerSchema.safeParse(await event.request.json().catch(() => null));
	if (!parsed.success) return Response.json({ error: 'invalid_subscription' }, { status: 400 });
	const { endpoint, keys, platform } = parsed.data;

	const { supabaseAdmin } = await import('@/lib/db/supabase-client');

	// FCM tokens (android-native) carry no web-push keys — NOT NULL columns
	// take a placeholder instead of a schema change.
	const p256dh = keys?.p256dh ?? 'fcm';
	const auth = keys?.auth ?? 'fcm';

	// Same browser re-subscribing (permission churn) → upsert on endpoint.
	// (from() as any — supabase-js generic resolution on this Database shape
	// requires per-call casts; same reason email.ts does this.)
	const { error: upsertErr } = await (supabaseAdmin.from('push_subscriptions') as any).upsert(
		{ user_id: userId, endpoint, p256dh, auth, platform },
		{ onConflict: 'endpoint' }
	);
	if (upsertErr) {
		console.error('[push] register failed:', upsertErr.message);
		return Response.json({ error: 'db_error' }, { status: 500 });
	}

	// Device cap: keep the newest MAX_DEVICES (a subscription moved to
	// another account no longer belongs to this user — delete theirs only).
	const { data: mine } = await (supabaseAdmin.from('push_subscriptions') as any)
		.select('id,created_at')
		.eq('user_id', userId)
		.order('created_at', { ascending: false });
	const extra = (mine ?? []).slice(MAX_DEVICES);
	if (extra.length > 0) {
		await (supabaseAdmin.from('push_subscriptions') as any)
			.delete()
			.in('id', extra.map((r: { id: string }) => r.id));
	}

	return Response.json({ ok: true });
};

export const DELETE: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const parsed = unregisterSchema.safeParse(await event.request.json().catch(() => null));
	if (!parsed.success) return Response.json({ error: 'invalid_endpoint' }, { status: 400 });

	const { supabaseAdmin } = await import('@/lib/db/supabase-client');
	await (supabaseAdmin.from('push_subscriptions') as any)
		.delete()
		.eq('user_id', userId)
		.eq('endpoint', parsed.data.endpoint);

	return Response.json({ ok: true });
};
