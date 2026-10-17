/**
 * Web Push (W3C VAPID) sender — BFF side.
 *
 * Uses the `web-push` package against raw browser Push API subscriptions
 * (Chrome→FCM endpoint, Firefox→Mozilla, Safari→APNs — one protocol).
 * Deliberately NOT Firebase/FCM-the-platform: no project, no service
 * account, no vendor lock (see #222 for the OneSignal/FCM evaluation).
 *
 * Env:
 *   VAPID_PUBLIC_KEY  — PUBLIC_VAPID_KEY on the client too (subscribe key)
 *   VAPID_PRIVATE_KEY — server-only
 *   VAPID_SUBJECT     — mailto: or https: contact for the push services
 */
import { env } from '$env/dynamic/private';
import webpush from 'web-push';
import { supabaseAdmin } from '$lib/db/supabase-client';

let configuredOnce = false;

function configured(): boolean {
	if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return false;
	if (!configuredOnce) {
		webpush.setVapidDetails(
			env.VAPID_SUBJECT || 'mailto:napath8899@gmail.com',
			env.VAPID_PUBLIC_KEY,
			env.VAPID_PRIVATE_KEY
		);
		configuredOnce = true;
	}
	return true;
}

export function isPushConfigured(): boolean {
	return !!env.VAPID_PUBLIC_KEY && !!env.VAPID_PRIVATE_KEY;
}

export interface PushPayload {
	title: string;
	body: string;
	/** In-app path opened on click, e.g. `/stock/AAPL`. */
	url?: string;
	/** Collapse key — one notification per alert rule. */
	tag?: string;
}

interface SubRow {
	id: string;
	endpoint: string;
	p256dh: string;
	auth: string;
}

/**
 * Send one payload to every registered device of a user. Returns the number
 * delivered; dead subscriptions (410/404) are pruned automatically — the
 * browser revokes them silently and only a send attempt reveals it.
 */
export async function pushToUser(userId: string, payload: PushPayload): Promise<number> {
	if (!configured()) {
		console.error('[push] send skipped: VAPID keys not configured');
		return 0;
	}

	const { data: subs, error } = await (supabaseAdmin.from('push_subscriptions') as any)
		.select('id,endpoint,p256dh,auth')
		.eq('user_id', userId)
		.limit(10);
	if (error) throw error;

	const json = JSON.stringify(payload);
	let delivered = 0;
	for (const sub of (subs ?? []) as SubRow[]) {
		try {
			await webpush.sendNotification(
				{ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
				json,
				{ TTL: 3600, urgency: 'high' }
			);
			delivered++;
		} catch (e: unknown) {
			const status = (e as { statusCode?: number }).statusCode;
			if (status === 404 || status === 410) {
				// Gone — prune so the table self-cleans.
				await (supabaseAdmin.from('push_subscriptions') as any)
					.delete()
					.eq('id', sub.id);
				console.log(`[push] pruned dead subscription (status ${status})`);
			} else {
				console.error(`[push] send failed (status ${status ?? 'n/a'}):`, (e as Error)?.message);
			}
		}
	}

	if (delivered > 0) {
		// (from() as any — supabase-js generic resolution on this Database
		// shape requires per-call casts; same reason email.ts does this.)
		try {
			await (supabaseAdmin.from('push_subscriptions') as any)
				.update({ last_used_at: new Date().toISOString() })
				.eq('user_id', userId);
		} catch {
			/* telemetry only */
		}
	}
	return delivered;
}
