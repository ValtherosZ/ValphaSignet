/**
 * Client Web Push helpers (W3C VAPID). Subscribes through the EXISTING
 * workbox service worker (the push/notificationclick handlers ride inside
 * it via `workbox.importScripts` — see public/sw-push.js).
 */
import { bff } from '$lib/api-client/index';

/** SvelteKit public env (inlined at build time). */
const VAPID_PUBLIC_KEY = import.meta.env.PUBLIC_VAPID_KEY || '';

export function isPushSupported(): boolean {
	if (isCapacitorNative()) return true; // FCM bridge replaces the Push API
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

/** True inside the Capacitor Android shell (native plugins available). */
export function isCapacitorNative(): boolean {
	return (
		typeof window !== 'undefined' &&
		!!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
			?.isNativePlatform?.()
	);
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
	if (isCapacitorNative()) {
		try {
			const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
			const { token } = await FirebaseMessaging.getToken();
			return !!token;
		} catch {
			return false;
		}
	}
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
 * Android native (Capacitor shell): FCM via @capacitor-firebase/messaging.
 * The plugin only exists on the native bridge — dynamically imported so the
 * browser bundle never pulls Firebase in.
 */
async function enableAndroidNativePush(): Promise<'granted' | 'denied' | 'error'> {
	try {
		const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');

		const perm = await FirebaseMessaging.requestPermissions();
		if (perm.receive === 'denied') return 'denied';
		if (perm.receive !== 'granted') return 'error';

		// Dedicated notification channel (Android) so users can tune alert
		// behavior/vibration separately. Best-effort — default channel works too.
		try {
			await FirebaseMessaging.createChannel({ id: 'alerts', name: 'Market Alerts' });
		} catch {
			/* older plugin/no-op — default channel still shows */
		}

		const { token } = await FirebaseMessaging.getToken();
		if (!token) return 'error';

		await bff('/api/push/register', {
			method: 'POST',
			body: { endpoint: token, platform: 'android-native' }
		});
		return 'granted';
	} catch (e) {
		console.error('[push] android enable failed:', e);
		return 'error';
	}
}

/**
 * Ask permission + subscribe + register with the BFF.
 * Returns 'granted' | 'denied' | 'unsupported' | 'error'.
 */
export async function enableDevicePush(): Promise<'granted' | 'denied' | 'unsupported' | 'error'> {
	if (isCapacitorNative()) return enableAndroidNativePush();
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
		if (isCapacitorNative()) {
			const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
			const { token } = await FirebaseMessaging.getToken();
			if (token) {
				await bff('/api/push/register', {
					method: 'DELETE',
					body: { endpoint: token }
				}).catch(() => {});
				await FirebaseMessaging.deleteToken();
			}
			return;
		}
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
