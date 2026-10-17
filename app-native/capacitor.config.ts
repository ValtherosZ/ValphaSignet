import type { CapacitorConfig } from '@capacitor/cli';

/**
 * ValphaSignet Android shell — remote-URL strategy.
 *
 * The WebView loads the live site (SSR app + Clerk auth), so the app origin
 * IS the site origin: Clerk cookies/sessions, CSP, and LINE/Google OAuth all
 * work with zero backend or Clerk-config changes. `allowNavigation` keeps the
 * auth + billing chains INSIDE the WebView (session cookies must land in-app):
 * anything not on the list opens in the system browser (external links).
 *
 * webDir is a stub — Capacitor requires it to exist even in remote-URL mode.
 */
const config: CapacitorConfig = {
	appId: 'xyz.valphasignet.app',
	appName: 'ValphaSignet',
	webDir: 'www',
	// Marks every WebView request so the site can skip the marketing
	// landing inside the app (unauthenticated → straight to /login).
	appendUserAgent: 'ValphaSignetApp',
	server: {
		url: 'https://www.valphasignet.xyz',
		allowNavigation: [
			'clerk.valphasignet.xyz',
			'accounts.google.com',
			'access.line.me',
			'*.stripe.com'
		]
	},
	android: {
		allowMixedContent: false
	},
	plugins: {
		SplashScreen: {
			launchShowDuration: 1200,
			launchAutoHide: true,
			backgroundColor: '#09090B',
			androidScaleType: 'CENTER_CROP',
			showSpinner: false
		}
	}
};

export default config;
