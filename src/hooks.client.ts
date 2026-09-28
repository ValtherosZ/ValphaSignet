/**
 * Sentry browser init (INFRA-3). DSN comes from PUBLIC_SENTRY_DSN (Vercel).
 * No DSN configured -> init is skipped entirely (SDK stays inert; zero
 * network, zero cost).
 */
import * as Sentry from '@sentry/sveltekit';
import { browser } from '$app/environment';
import { SENTRY_FALLBACK_DSN } from '$lib/sentry-dsn';

// DSN is public by design (ships in the client bundle regardless). Env var
// wins when the host injects it — the fallback (single source: lib/sentry-dsn)
// makes activation independent of build-env delivery, which failed silently
// on Vercel across three builds.
const dsn = import.meta.env.PUBLIC_SENTRY_DSN || SENTRY_FALLBACK_DSN;

// Ingest path: through the Worker gateway when configured (same edge as the
// rest of the app's data — survives Vercel cold starts and keeps the CSP
// tight), else the same-origin BFF tunnel (ad-blocker/CSP immunity).
const WORKER_URL = import.meta.env.VITE_WORKER_URL as string | undefined;
const tunnel = WORKER_URL ? `${WORKER_URL}/sentry-envelope` : '/api/sentry-tunnel';

if (browser && dsn) {
		Sentry.init({
			dsn,
			// Deploy attribution: injected at build time via vite `define`
			// (vite.config.ts) from VERCEL_GIT_COMMIT_SHA — matches the server
			// release (`valphasignet@<sha>`) so client + server events group.
			release: __APP_RELEASE__,
			tracesSampleRate: 0.1,
			environment: import.meta.env.PROD ? 'production' : 'development',
			initialScope: { tags: { component: 'app-client' } },
			// Relay through our own origin(s): the enforcing CSP connect-src
			// doesn't allow *.ingest.sentry.io, and ad-blockers block it at the
			// network level. Worker tunnel: gateway/src/routes/sentry-tunnel.ts;
			// BFF fallback: /api/sentry-tunnel.
			tunnel,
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
