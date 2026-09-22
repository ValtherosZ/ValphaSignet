/**
 * Sentry browser init (INFRA-3). DSN comes from PUBLIC_SENTRY_DSN (Vercel).
 * No DSN configured -> init is skipped entirely (SDK stays inert; zero
 * network, zero cost).
 */
import * as Sentry from '@sentry/sveltekit';
import { browser } from '$app/environment';

// DSN is public by design (ships in the client bundle regardless; same value
// as wrangler.jsonc + .env.production). Env var wins when the host injects
// it — the fallback makes activation independent of build-env delivery,
// which failed silently on Vercel across three builds.
const FALLBACK_DSN = 'https://4396049cd23f4b19a532392742ef8d1c@o4512122939768832.ingest.us.sentry.io/4512122962182144';
const dsn = import.meta.env.PUBLIC_SENTRY_DSN || FALLBACK_DSN;

if (browser && dsn) {
		Sentry.init({
			dsn,
			tracesSampleRate: 0.1,
			environment: import.meta.env.PROD ? 'production' : 'development',
			initialScope: { tags: { component: 'app-client' } },
			// Relay through our own origin: the enforcing CSP connect-src doesn't
			// allow *.ingest.sentry.io, and ad-blockers block it at the network
			// level. See /api/sentry-tunnel.
			tunnel: '/api/sentry-tunnel',
			// The SDK POSTs envelopes as plain string bodies, so the browser
			// defaults the request to `text/plain` — which SvelteKit's built-in
			// CSRF guard rejects with 403 (and `csrf = false` is a page-only
			// option, not valid on +server.ts). Setting an explicit content-type
			// via fetchOptions (spread last by makeFetchTransport) avoids the
			// form-submission classification; same-origin + the tunnel's host
			// allowlist remain the actual gates.
			transportOptions: {
				fetchOptions: {
					headers: { 'Content-Type': 'application/x-sentry-envelope' }
				}
			}
		});
	}

// Capture SvelteKit's client-side handled errors (load/action failures,
// navigation errors) — uncaught exceptions are captured by init() alone.
// Inert without a DSN: the wrapper passes the error through untouched.
export const handleError = Sentry.handleErrorWithSentry();
