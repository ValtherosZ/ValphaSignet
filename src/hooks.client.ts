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
		tracesSampleRate: 0.1
	});
}
