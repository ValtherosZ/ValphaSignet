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
import { handleWarm } from '../routes/warm';
import { handleAlertCheck } from '../routes/alert-check';
import { handleEconomicCheck } from '../routes/economic-check';
import { recordPricesToSupabase } from './price-history';
import { warmCrumb } from '../providers/yahoo';
import { warmHistory } from '../routes/history';
import { pruneD1 } from '../db';
import { pruneNotifications, pruneRetention } from './supabase-rest';
import { captureCron } from './cron-telemetry';

// ---- Last-run stamps (cron-stall catch-up) ---------------------------------
// Cloudflare cron triggers stall periodically on the free plan. A stall
// during a narrow window used to be a BLACKOUT until the next window (4h for
// economic-check, 24h for the daily prune). The stamps give guarded ticks a
// memory: a tick runs when it's inside its (widened) window AND the last run
// is older than the job interval — so any later tick inside the window
// catches up a missed run, and the widened window multiplies the chances.
// KV writes are eventually consistent; a late-propagating stamp can at worst
// admit one duplicate run, and every stamped job is idempotent by design.

const STAMP_PREFIX = 'cron:last:';

async function shouldRun(env: Env, job: string, minGapMs: number): Promise<boolean> {
	try {
		const last = await env.API_CACHE.get(STAMP_PREFIX + job);
		if (last && Date.now() - Number(last) < minGapMs) return false;
	} catch {
		/* KV blip — run anyway (worst case: one duplicate idempotent run) */
	}
	return true;
}

async function stampRun(env: Env, job: string): Promise<void> {
	// 2-day TTL self-cleans abandoned stamps (e.g. after a schedule change).
	await env.API_CACHE.put(STAMP_PREFIX + job, String(Date.now()), { expirationTtl: 2 * 86_400 }).catch(() => {});
}

/** Warm quotes, THEN evaluate alerts (CHAINED — was `Promise.allSettled`
 *  siblings): alert-check evaluates the D1 cached_quotes rows the warm just
 *  refreshed (its contract says so), and concurrent execution let it read
 *  >90s-stale rows and silently skip evaluation. A warm failure is caught so
 *  alerts still run — the sibling guarantee is preserved, only the order is
 *  fixed. */
export function tickWarmAndAlerts(env: Env): Promise<void> {
	return handleWarm(env)
		.catch((e) => {
			console.error('[cron] warm failed:', e);
			captureCron('warm', e);
		})
		.then(() => handleAlertCheck(env))
		.then(() => undefined)
		.catch((e) => {
			console.error('[cron] alert-check failed:', e);
			captureCron('alert-check', e);
		});
}

/** Keep Vercel functions warm (Hobby cold starts 8-10s). Bounded 8s, best-effort.
 * Runs on the exclusive-slot minute :x3 (every 5 min) — was every minute, but
 * 4 fetches stacked onto every core tick crowded the free-plan subrequest
 * budget; a 5-min ping cadence still outlives Hobby's cold-start idle window. */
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

/** Record prices to Supabase (sparklines). ~5-min cadence, stamp-guarded so
 *  a tick missed by a stalled cron runs on the next minute instead of
 *  leaving a gap. */
export async function tickRecordPrices(env: Env): Promise<void> {
	if (!(await shouldRun(env, 'record-prices', 4.5 * 60_000))) return;
	await recordPricesToSupabase(env);
	await stampRun(env, 'record-prices');
}

/** High-impact economic event check. ~4h cadence. The stamp is the catch-up:
 *  any tick inside the WIDENED window (first 15 min, was 5) runs it if the
 *  last success is >3.5h old — a stalled cron at HH:00 no longer blacks out
 *  alerts for 4h. */
export async function tickEconomicCheck(env: Env): Promise<unknown> {
	if (!(await shouldRun(env, 'economic', 3.5 * 3_600_000))) return undefined;
	const r = await handleEconomicCheck(env);
	await stampRun(env, 'economic');
	return r;
}

/**
 * Drive the BFF's `/api/cron/evaluate-alerts` every 10 minutes (CR-2).
 *
 * Vercel Hobby only allows DAILY crons, but that route owns the alert classes
 * the Worker can't evaluate — fundamentals (rsi, pe_ratio) + alert email
 * delivery — and its own docs say the split is intentional ("the Vercel
 * evaluate-alerts cron stays"). The Worker's every-minute cron therefore
 * pings it with the Vercel CRON_SECRET. The route self-guards (skips
 * price/change_percent rules to prevent double-fire, tryClaimRule cooldowns)
 * so overlapping with the daily Vercel cron entry is safe.
 *
 * Skips entirely (no fetch, no stamp) when CRON_SECRET isn't configured on
 * the Worker — graceful no-op like the other optional integrations.
 */
export async function tickEvaluateAlerts(env: Env): Promise<void> {
	if (!env.CRON_SECRET) return;
	// 10-min cadence with a 2-min catch-up window (same shape as
	// tickRecordPrices): a stalled cron minute doesn't skip the run.
	const now = new Date();
	if (now.getUTCMinutes() % 10 >= 2) return;
	if (!(await shouldRun(env, 'evaluate-alerts', 9 * 60_000))) return;

	const base = 'https://www.valphasignet.xyz';
	try {
		const res = await fetch(`${base}/api/cron/evaluate-alerts`, {
			headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
			// 55s, not 30: the authed route evaluates fundamentals (FMP) and
			// sends alert emails — on a Hobby function that legitimately runs
			// 30-55s, and a 30s client abort made EVERY ping "fail" (no KV
			// stamp ever wrote) while the route actually completed server-side.
			// 55s stays under Vercel's 60s function ceiling.
			signal: AbortSignal.timeout(55_000)
		});
		// The route answers 200 {ok:...} on success; 403/5xx means auth or the
		// BFF is sick — surface it (was silent by default otherwise).
		if (!res.ok) {
			const detail = await res.text().catch(() => '');
			throw new Error(`evaluate-alerts → ${res.status}: ${detail.slice(0, 120)}`);
		}
		await stampRun(env, 'evaluate-alerts');
	} catch (e) {
		console.error('[cron] evaluate-alerts ping failed:', e instanceof Error ? e.message : e);
		captureCron('evaluate-alerts-ping', e);
	}
}

/** Warm 1y history cache (Yahoo crumb first so the fetch doesn't stall). Window: every 15th minute. */
export function tickWarmHistory(env: Env): Promise<unknown> {
	return warmCrumb(env).then(() => warmHistory(env));
}

/**
 * Digest catch-up ping — Vercel Hobby crons are documented as delayable and
 * are observably skippable (2026-10-15: the 21:00 UTC daily-digest never
 * invoked; a manual trigger later ran the pipeline clean — users 13, digests
 * 16, errors 0). Belt-and-suspenders: on weekday evenings the Worker pings
 * the digest route itself. The route's per-user per-UTC-day dedupe is the
 * idempotency guard — when the Vercel cron already ran, the ping no-ops
 * (every user skipped); when it missed, the ping delivers the digest.
 *
 * Window: 21:05–21:14 UTC, Mon–Fri (matches the `0 21 * * 1-5` schedule
 * with the same widened-window + KV-stamp catch-up shape as economic-check).
 */
export async function tickDigestCatchup(env: Env): Promise<void> {
	if (!env.CRON_SECRET) return;
	if (!(await shouldRun(env, 'digest-catchup', 23 * 3_600_000))) return;
	const base = 'https://www.valphasignet.xyz';
	try {
		const res = await fetch(`${base}/api/cron/daily-digest`, {
			headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
			// 55s — the route legitimately runs 15-20s today and grows with
			// the user base; a 30s client abort would false-fail every ping
			// (same lesson as the evaluate-alerts timeout fix).
			signal: AbortSignal.timeout(55_000)
		});
		if (!res.ok) {
			const detail = await res.text().catch(() => '');
			throw new Error(`daily-digest catch-up → ${res.status}: ${detail.slice(0, 120)}`);
		}
		await stampRun(env, 'digest-catchup');
		console.log('[cron] digest catch-up ping ok (route deduped if the Vercel cron already ran)');
	} catch (e) {
		console.error('[cron] digest catch-up ping failed:', e instanceof Error ? e.message : e);
		captureCron('digest-catchup-ping', e);
	}
}

/**
 * Daily D1 + Supabase housekeeping (prune warm_runs/ai_insights/etc, old
 * notifications, PDPA retention). Window: the full 03:00-03:59 UTC hour
 * (was 4 minutes — a stalled cron used to cost a full day of growth). The
 * stamp dedupes the widened window to once per ~23h. Returns a promise that
 * resolves when all prunes settle (each with its own catch) so the cron
 * caller can `ctx.waitUntil` it — fire-and-forget work risks cancellation
 * once `scheduled()` resolves.
 */
export async function tickDailyPrune(env: Env): Promise<void> {
	if (!(await shouldRun(env, 'prune', 23 * 3_600_000))) return;
	await Promise.allSettled([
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
	]);
	await stampRun(env, 'prune');
}

// ---- Window guards (pure, unit-testable) ---------------------------------
// Widened per P0-4: each guarded job gets MULTIPLE chances per window so a
// single stalled minute doesn't skip it; the KV stamps (above) dedupe the
// extra chances. History-warm stays narrow — a 15-min gap self-heals.

export function isPriceRecordWindow(now: Date): boolean {
	const m = now.getUTCMinutes();
	return m % 5 === 0 || m % 5 === 1;
}
export function isEconomicWindow(now: Date): boolean {
	return now.getUTCHours() % 4 === 0 && now.getUTCMinutes() < 15;
}
export function isDigestCatchupWindow(now: Date): boolean {
	const day = now.getUTCDay();
	return day >= 1 && day <= 5 && now.getUTCHours() === 21 && now.getUTCMinutes() >= 5 && now.getUTCMinutes() < 15;
}
export function isHistoryWarmWindow(now: Date): boolean {
	return now.getUTCMinutes() % 15 === 0;
}
export function isDailyPruneWindow(now: Date): boolean {
	return now.getUTCHours() === 3;
}
