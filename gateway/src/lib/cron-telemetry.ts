/**
 * Cron-path Sentry capture (shared). Lives outside `lib/schedule.ts` so
 * non-schedule modules (price-history, warm, email-push) can use it without
 * a circular import — schedule.ts imports THEM for its tick handlers.
 *
 * Captures with the job tag, then flushes before the isolate can suspend:
 * `withSentry` only auto-flushes on the fetch path — events raised inside
 * `waitUntil` (crons/waitUntil chains) need an explicit flush or the runtime
 * may drop them. Inert (no-op) unless the SDK is initialized (SENTRY_DSN).
 */
import * as Sentry from '@sentry/cloudflare';

export function captureCron(job: string, e: unknown, level: 'error' | 'warning' = 'error'): void {
	Sentry.withScope((scope) => {
		scope.setTag('cron_job', job);
		scope.setLevel(level);
		Sentry.captureException(e);
	});
	void Sentry.flush(5_000);
}
