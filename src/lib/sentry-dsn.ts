/**
 * Single source of truth for the Sentry DSN fallback (WRAP-S1).
 *
 * The DSN is public by design (it ships in the client bundle regardless).
 * The runtime env var `PUBLIC_SENTRY_DSN` always WINS when the host injects
 * it — the fallback makes activation independent of build-env delivery,
 * which failed silently on Vercel across three builds (see hooks.client.ts).
 *
 * Consumers: src/hooks.client.ts, src/hooks.server.ts.
 * MUST MATCH the gateway copy in `wrangler.jsonc` (SENTRY_DSN var) — if you
 * rotate the DSN in Sentry, change all three in the same commit (a mismatch
 * only splits events between two projects).
 */
export const SENTRY_FALLBACK_DSN =
	'https://4396049cd23f4b19a532392742ef8d1c@o4512122939768832.ingest.us.sentry.io/4512122962182144';
