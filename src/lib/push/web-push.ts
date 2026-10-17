/**
 * Client Web Push helpers (W3C VAPID). Subscribes through the EXISTING
 * workbox service worker (the push/notificationclick handlers ride inside
 * it via `workbox.importScripts` — see public/sw-push.js).
 */
import { bff } from '$lib/api-client/index';

/** SvelteKit public env (inlined at build time). */
const VAPID_PUBLIC_KEY = import.meta.env.PUBLIC_VAPID_KEY || '';

export function isPushSupported(): boolean {
	return (
		typeof window !== 'undefined' &&
		'serviceWorker' in navigator &&
		'PushManager' in window &&
		'Notification' in window
	);
}

/** iOS 16.4+: web push ONLY works for installed PWAs (home-screen apps). */
export function isStandaloneDisplay(): boolean {
	try {
		return (
			window.matchMedia('(display-mode: standalone)').matches ||
			// iOS Safari doesn't support display-mode until 16.4+; navigator.standalone is the legacy signal.
			(navigator as unknown as { standalone?: boolean }).standalone === true
		);
	} catch {
		return false;
	}
}

export type PermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function permissionState(): PermissionState {
	if (!isPushSupported()) return 'unsupported';
	return Notification.permission as PermissionState;
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
	const padding = '='.repeat((4 - (base64.length % 4)) % 4);
	const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
	const raw = atob(b64);
	const out = new Uint8Array(raw.length);
	for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
	return out;
}

/** Is THIS browser subscribed (checks the SW registration, not the server)? */
export async function isSubscribedLocally(): Promise<boolean> {
	if (!isPushSupported()) return false;
	try {
		const reg = await navigator.serviceWorker.ready;
		const sub = await reg.pushManager.getSubscription();
		return !!sub;
	} catch {
		return false;
	}
}

/**
 * Ask permission + subscribe + register with the BFF.
 * Returns 'granted' | 'denied' | 'unsupported' | 'error'.
 */
export async function enableDevicePush(): Promise<'granted' | 'denied' | 'unsupported' | 'error'> {
	if (!isPushSupported() || !VAPID_PUBLIC_KEY) return 'unsupported';

	let permission = Notification.permission;
	if (permission === 'default') {
		permission = await Notification.requestPermission();
	}
	if (permission !== 'granted') return 'denied';

	try {
		const reg = await navigator.serviceWorker.ready;
		let sub = await reg.pushManager.getSubscription();
		if (!sub) {
			sub = await reg.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
			});
		}
		const json = sub.toJSON();
		if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return 'error';

		const platform = isStandaloneDisplay()
			? /iphone|ipad|ipod/i.test(navigator.userAgent)
				? 'ios-pwa'
				: 'web'
			: 'web';

		await bff('/api/push/register', {
			method: 'POST',
			body: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth }, platform }
		});
		return 'granted';
	} catch (e) {
		console.error('[push] enable failed:', e);
		return 'error';
	}
}

/** Unsubscribe locally + unregister server-side. */
export async function disableDevicePush(): Promise<void> {
	try {
		const reg = await navigator.serviceWorker.ready;
		const sub = await reg.pushManager.getSubscription();
		if (sub) {
			const json = sub.toJSON();
			if (json.endpoint) {
				await bff('/api/push/register', {
					method: 'DELETE',
					body: { endpoint: json.endpoint }
				}).catch(() => {});
			}
			await sub.unsubscribe();
		}
	} catch (e) {
		console.error('[push] disable failed:', e);
	}
}
