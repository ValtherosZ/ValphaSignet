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
	const web = !!env.VAPID_PUBLIC_KEY && !!env.VAPID_PRIVATE_KEY;
	const fcm = !!env.FIREBASE_SERVICE_ACCOUNT;
	return web || fcm;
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
 * delivered; dead subscriptions (410/404 web-push, not-registered FCM) are
 * pruned automatically — the browser/OS revokes them silently and only a
 * send attempt reveals it.
 *
 * Two transports by platform:
 *   web/ios-pwa/android-web → W3C web-push (VAPID)
 *   android-native          → FCM via firebase-admin (Capacitor shell tokens)
 */
export async function pushToUser(userId: string, payload: PushPayload): Promise<number> {
	if (!isPushConfigured()) {
		console.error('[push] send skipped: no push transport configured (VAPID / FIREBASE_SERVICE_ACCOUNT)');
		return 0;
	}

	const { data: subs, error } = await (supabaseAdmin.from('push_subscriptions') as any)
		.select('id,endpoint,p256dh,auth,platform')
		.eq('user_id', userId)
		.limit(10);
	if (error) throw error;

	const rows = (subs ?? []) as Array<SubRow & { platform: string }>;
	const fcmRows = rows.filter((r) => r.platform === 'android-native');
	const webRows = rows.filter((r) => r.platform !== 'android-native');

	let delivered = 0;

	// --- FCM path ---
	if (fcmRows.length > 0) {
		delivered += await sendViaFcm(fcmRows, payload);
	}

	// --- Web-push path ---
	if (webRows.length > 0 && configured()) {
		const json = JSON.stringify(payload);
		for (const sub of webRows) {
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

// ─── FCM transport (android-native) ──────────────────────────────

async function fcmMessaging() {
	// Default (unnamed) app — getMessaging() resolves the DEFAULT app, so the
	// app MUST be initialized unnamed. getApps() guards double-init on the
	// warm serverless instance. (The original named-app version threw
	// "default Firebase app does not exist" on every send.)
	const { initializeApp, cert, getApps } = await import('firebase-admin/app');
	const { getMessaging } = await import('firebase-admin/messaging');
	if (getApps().length === 0) {
		const account = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT!) as Parameters<typeof cert>[0];
		initializeApp({ credential: cert(account) });
	}
	return getMessaging();
}

async function sendViaFcm(rows: Array<SubRow & { platform: string }>, payload: PushPayload): Promise<number> {
	if (!env.FIREBASE_SERVICE_ACCOUNT) {
		console.error('[push] FCM send skipped: FIREBASE_SERVICE_ACCOUNT not configured');
		return 0;
	}
	try {
		const messaging = await fcmMessaging();
		const res = await messaging.sendEachForMulticast({
			tokens: rows.map((r) => r.endpoint),
			notification: { title: payload.title, body: payload.body },
			data: payload.url ? { url: payload.url } : {},
			android: { priority: 'high', notification: { channelId: 'alerts', tag: payload.tag } }
		});
		// Prune dead tokens (app uninstalled / token rotated).
		res.responses.forEach((r, i) => {
			if (!r.success && r.error?.code === 'messaging/registration-token-not-registered') {
				(supabaseAdmin.from('push_subscriptions') as any)
					.delete()
					.eq('id', rows[i].id)
					.catch(() => {});
			}
		});
		return res.successCount;
	} catch (e) {
		console.error('[push] FCM send failed:', e instanceof Error ? e.message : e);
		return 0;
	}
}
