/**
 * Cron tick handlers (MAIN-FN decomposition).
 *
 * Each exported function is one named, independently-testable job. The
 * every-minute dispatcher in index.ts only decides WHICH handlers run on a
 * tick (via the window guards below); all execution details live here.
 * Handlers are fire-and-forget by contract — callers wrap in waitUntil;
 * each swallows/logs its own errors so one failing job never blocks others.
 */
import type { Env } from '../env';
import * as Sentry from '@sentry/cloudflare';
import { handleWarm } from '../routes/warm';
import { handleAlertCheck } from '../routes/alert-check';
import { handleEconomicCheck } from '../routes/economic-check';
import { recordPricesToSupabase } from './price-history';
import { warmCrumb } from '../providers/yahoo';
import { warmHistory } from '../routes/history';
import { pruneD1 } from '../db';
import { pruneNotifications, pruneRetention } from './supabase-rest';

/**
 * Capture a cron-job failure with its job tag, then flush before the isolate
 * can suspend. `withSentry` only auto-flushes on the fetch path — events
 * raised inside `waitUntil` (crons) need an explicit flush or the runtime
 * may drop them. Inert (no-op) unless the SDK is initialized (SENTRY_DSN).
 */
function captureCron(job: string, e: unknown): void {
	Sentry.withScope((scope) => {
		scope.setTag('cron_job', job);
		scope.setLevel('error');
		Sentry.captureException(e);
	});
	void Sentry.flush(5_000);
}

/** Warm quotes + evaluate alerts as SIBLINGS (a warm rejection never skips alerts). */
export function tickWarmAndAlerts(env: Env): Promise<void> {
	return Promise.allSettled([handleWarm(env), handleAlertCheck(env)]).then((rs) => {
		for (const r of rs)
			if (r.status === 'rejected') {
				console.error('[cron] job failed:', r.reason);
				captureCron('warm+alerts', r.reason);
			}
	});
}

/** Keep Vercel functions warm (Hobby cold starts 8-10s). Bounded 8s, best-effort. */
export function tickKeepVercelWarm(): Promise<unknown> {
	// /api/screener is the heaviest user-facing BFF route (TradingView scan —
	// can't move to the Worker, TV blocks CF IPs) so it's the one worth
	// keeping warm. /api/equity was sunset in PR #74 and 403'd.
	const PATHS = ['/api/health', '/api/market-news?limit=5', '/api/assets', '/api/screener?mode=sectors'];
	return Promise.all(
		PATHS.map(
			(path) =>
				fetch(`https://www.valphasignet.xyz${path}`, { signal: AbortSignal.timeout(8_000) }).catch(() => {})
		)
	);
}

/** Record prices to Supabase (sparklines). Window: every 5th minute. */
export function tickRecordPrices(env: Env): Promise<void> {
	return recordPricesToSupabase(env);
}

/** High-impact economic event check. Window: every 4th hour, first 5 min. */
export function tickEconomicCheck(env: Env): Promise<unknown> {
	return handleEconomicCheck(env);
}

/** Warm 1y history cache (Yahoo crumb first so the fetch doesn't stall). Window: every 15th minute. */
export function tickWarmHistory(env: Env): Promise<unknown> {
	return warmCrumb(env).then(() => warmHistory(env));
}

/**
 * Daily D1 housekeeping (prune warm_runs/ai_insights/etc + old notifications).
 * Window: 03:00-03:04 UTC. Returns a promise that resolves when all three
 * prunes settle (each with its own catch) so the cron caller can
 * `ctx.waitUntil` it — fire-and-forget work risks cancellation once
 * `scheduled()` resolves.
 */
export function tickDailyPrune(env: Env): Promise<void> {
	return Promise.allSettled([
		pruneD1(env.DB).catch((e) => {
			console.error('[prune] failed:', e);
			captureCron('daily-prune', e);
		}),
		pruneNotifications(env).catch((e) => {
			console.error('[prune-notif] failed:', e);
			captureCron('prune-notifications', e);
		}),
		pruneRetention(env).catch((e) => {
			console.error('[prune-retention] failed:', e);
			captureCron('prune-retention', e);
		})
	]).then(() => undefined);
}

/** Pre-market weekday warm: crumb first, then the full warm. */
export function tickPremarketWarm(env: Env): Promise<unknown> {
	return warmCrumb(env)
		.then(() => handleWarm(env))
		.catch((e) => {
			console.error('[premarket-warm] failed:', e);
			captureCron('premarket-warm', e);
		});
}

// ---- Window guards (pure, unit-testable) ---------------------------------

export function isPriceRecordWindow(now: Date): boolean {
	return now.getUTCMinutes() % 5 === 0;
}
export function isEconomicWindow(now: Date): boolean {
	return now.getUTCHours() % 4 === 0 && now.getUTCMinutes() < 5;
}
export function isHistoryWarmWindow(now: Date): boolean {
	return now.getUTCMinutes() % 15 === 0;
}
export function isDailyPruneWindow(now: Date): boolean {
	return now.getUTCHours() === 3 && now.getUTCMinutes() < 5;
}
