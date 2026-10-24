import { defineConfig } from 'vite';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { SvelteKitPWA } from '@vite-pwa/sveltekit';
import { sentryVitePlugin } from '@sentry/vite-plugin';

// ── Sentry release + sourcemap upload (WRAP-S1/S2) ────────────────────────
// Release id shared by the client define (__APP_RELEASE__ → hooks.client.ts)
// and the sourcemap upload below — MUST match the server release
// (`valphasignet@${VERCEL_GIT_COMMIT_SHA}` in hooks.server.ts).
const GIT_SHA = process.env.VERCEL_GIT_COMMIT_SHA;
const APP_RELEASE = `valphasignet@${GIT_SHA ?? 'dev'}`;
// Sourcemaps are generated + uploaded ONLY when a Sentry auth token is
// present (set SENTRY_AUTH_TOKEN + SENTRY_ORG + SENTRY_PROJECT in Vercel).
// Without it, builds are byte-identical to before (no maps in the output —
// they'd ship publicly and leak sources).
const SENTRY_UPLOAD =
	process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT;

export default defineConfig({
	server: {
		port: 3000,
		// The dev watcher crashed with ENOMEM scandir'ing Vercel build
		// artifacts (.vercel/output/** is a huge nested tree). Ignore deploy
		// output dirs — dev-only setting, builds are unaffected.
		watch: {
			ignored: ['**/.vercel/**', '**/.wrangler/**']
		}
	},
	define: {
		__APP_RELEASE__: JSON.stringify(APP_RELEASE)
	},
	build: {
		sourcemap: !!SENTRY_UPLOAD,
		rollupOptions: {
			output: {
				manualChunks(id) {
					if (id.includes('node_modules/')) {
						if (
							id.includes('/layerchart/') ||
							id.includes('/layercake/') ||
							id.includes('/d3-')
						) {
							return 'charts';
						}
					}
				}
			}
		}
	},
	plugins: [
		tailwindcss(),
		sveltekit(),
		SvelteKitPWA({
			registerType: 'autoUpdate',
			injectRegister: true,
			includeAssets: ['favicon.png', 'favicon.ico', 'apple-touch-icon-180x180.png'],
			manifest: {
				name: 'ValphaSignet',
				short_name: 'ValphaSignet',
				description: 'Pro Trading Dashboard',
				theme_color: '#14b8a6',
				background_color: '#faf9f7',
				display: 'standalone',
				orientation: 'any',
				scope: '/',
				start_url: '/',
				icons: [
					{ src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
					{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
					{ src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
					{
						src: 'maskable-icon-512x512.png',
						sizes: '512x512',
						type: 'image/png',
						purpose: 'maskable'
					}
				]
			},
			workbox: {
				globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2}'],
				navigateFallback: null,
				cleanupOutdatedCaches: true,
				clientsClaim: true,
				// Web Push handlers ride inside the generated SW (push +
				// notificationclick). Plain script — see public/sw-push.js.
				importScripts: ['/sw-push.js'],
				runtimeCaching: [
					{
						urlPattern: ({ url }) => url.pathname.startsWith('/api'),
						handler: 'NetworkOnly'
					},
					{
						urlPattern: ({ request }) => request.mode === 'navigate',
						handler: 'NetworkFirst',
						options: { networkTimeoutSeconds: 3 }
					},
					{
						urlPattern: /^https:\/\/fonts\.(gstatic|googleapis)\.com\/.*/i,
						handler: 'CacheFirst',
						options: {
							cacheName: 'google-fonts',
							expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
							cacheableResponse: { statuses: [0, 200] }
						}
					}
				]
			}
		}),
		// MUST be last (sees the final chunks). Uploads client sourcemaps under
		// the release above, then DELETES the .map files so they never ship
		// publicly. Inert without SENTRY_AUTH_TOKEN/ORG/PROJECT (see above) —
		// the plugin errors at build time if half-configured, hence the gate.
		...(SENTRY_UPLOAD
			? [
					sentryVitePlugin({
						authToken: process.env.SENTRY_AUTH_TOKEN,
						org: process.env.SENTRY_ORG,
						project: process.env.SENTRY_PROJECT,
						release: { name: APP_RELEASE },
						sourcemaps: { deleteSourcemapsAfterUpload: true }
					})
				]
			: [])
	]
});
