/**
 * Sentry browser init (INFRA-3). DSN comes from PUBLIC_SENTRY_DSN (Vercel).
 * No DSN configured -> init is skipped entirely (SDK stays inert; zero
 * network, zero cost).
 */
import * as Sentry from '@sentry/sveltekit';
import { browser } from '$app/environment';

const dsn = import.meta.env.PUBLIC_SENTRY_DSN as string | undefined;

if (browser && dsn) {
	Sentry.init({
		dsn,
		tracesSampleRate: 0.1,
		// Relay through our own origin: the enforcing CSP connect-src doesn't
		// allow *.ingest.sentry.io, and ad-blockers block it at the network
		// level. See /api/sentry-tunnel.
		tunnel: '/api/sentry-tunnel',
		// SvelteKit's CSRF guard rejects form-content-type POSTs (text/plain
		// included — what the SDK sends). Rewrite the envelope request to a
		// neutral content-type so the tunnel POST passes; `csrf = false` is a
		// page-only option and can't be set on a +server.ts route.
		transportOptions: {
			fetchFunction: (input: RequestInfo | URL, init?: RequestInit) => {
				const req = input instanceof Request ? input : new Request(input, init);
				const headers = new Headers(req.headers);
				headers.set('content-type', 'application/x-sentry-envelope');
				return fetch(new Request(req, { headers }));
			}
		}
	});
}
