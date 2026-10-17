/**
 * Web Push handlers, imported into the generated Workbox service worker via
 * vite-plugin-pwa's `workbox.importScripts` (see vite.config.ts). Kept as a
 * plain dependency-free script — no build step, no imports, cache-forever.
 *
 * Payload contract (src/lib/server/push.ts):
 *   { title, body, url, tag }
 */
/* eslint-disable no-restricted-globals */
self.addEventListener('push', (event) => {
	let data = {};
	try {
		data = event.data ? event.data.json() : {};
	} catch (e) {
		data = { title: 'ValphaSignet', body: event.data ? event.data.text() : '' };
	}

	const title = data.title || 'ValphaSignet';
	const options = {
		body: data.body || '',
		tag: data.tag || 'valpha-alert', // collapse duplicates for the same rule
		renotify: true,
		icon: '/pwa-192x192.png',
		badge: '/pwa-64x64.png',
		data: { url: data.url || '/' }
	};

	event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const url = (event.notification.data && event.notification.data.url) || '/';

	event.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
			for (const client of clientList) {
				if ('focus' in client) {
					client.focus();
					if ('navigate' in client) client.navigate(url).catch(() => {});
					return;
				}
			}
			return self.clients.openWindow(url);
		})
	);
});
