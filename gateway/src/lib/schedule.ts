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

/**
 * D1-backed last-run stamps (#218 phase 2 — KV write diet).
 * The stamps were the second-largest KV write source (~454/day from
 * record-prises + evaluate-alerts + economic). D1 free tier gives 100k
 * writes/day, so moving them costs nothing and keeps the KV budget clean.
 * Falls back to KV reads (not writes) when D1 is unavailable.
 *
 * The ONE way to read a stamp. /ops-stats used to read KV directly and kept
 * doing so after the writes moved here — its "Cron stamps" chips showed
 * every job as stale from the day of the move.
 */
export async function getStamp(env: Env, job: string): Promise<number | null> {
	try {
		const row = await env.DB
			.prepare('SELECT ts FROM cron_stamps WHERE job = ?')
			.bind(job)
			.first<{ ts: number }>();
		return row?.ts ?? null;
	} catch {
		// D1 unavailable — fall back to a KV read (old stamps may still exist).
		try {
			const v = await env.API_CACHE.get(STAMP_PREFIX + job);
			return v ? Number(v) : null;
		} catch {
			return null;
		}
	}
}

async function setStamp(env: Env, job: string): Promise<void> {
	const ts = Date.now();
	try {
		await env.DB
			.prepare(
				`INSERT INTO cron_stamps (job, ts) VALUES (?, ?)
				ON CONFLICT(job) DO UPDATE SET ts = excluded.ts`
			)
			.bind(job, ts)
			.run();
	} catch {
		// D1 unavailable — best-effort KV write (rare, better than losing the stamp entirely).
		await env.API_CACHE.put(STAMP_PREFIX + job, String(ts), { expirationTtl: 2 * 86_400 }).catch(() => {});
	}
}

async function shouldRun(env: Env, job: string, minGapMs: number): Promise<boolean> {
	try {
		const last = await getStamp(env, job);
		if (last && Date.now() - last < minGapMs) return false;
	} catch {
		/* blip — run anyway (worst case: one duplicate idempotent run) */
	}
	return true;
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
		// Stamped only when alert-check completed without throwing: this is
		// the heartbeat that checkAlertChainStall reads.
		.then(() => setStamp(env, 'warm-alerts'))
		.then(() => undefined)
		.catch((e) => {
			console.error('[cron] alert-check failed:', e);
			captureCron('alert-check', e);
		});
}

/** Keep Vercel functions warm (Hobby cold starts 8-10s). Bounded 8s, best-effort.
 * Runs on the exclusive-slot minute :x3 (every 5 min) — was every minute, but
 * 4 fetches stacked onto every core tick crowded the free-plan subrequest
 * budget; a 5-min ping cadence still outlives Hobby's cold-start idle window.
 * Doubles as Vercel availability telemetry: ALL pings failing increments a KV
 * consecutive-failure counter (any success resets it) — tickQuotaGuard turns
 * ≥3 consecutive into an owner LINE alert.
 *
 * Gated to US market hours ±2h (see isKeepWarmWindow): the pings are pure
 * keep-alive, ~1.5% of a Hobby invocation budget spent reheating empty
 * night-time functions. Off-window the evaluate-alerts ping (every 10 min,
 * 24/7) still exercises Vercel, so a real outage isn't silent. */
export async function tickKeepVercelWarm(env: Env): Promise<unknown> {
	// /api/screener is the heaviest user-facing BFF route (TradingView scan —
	// can't move to the Worker, TV blocks CF IPs) so it's the one worth
	// keeping warm. /api/equity was sunset in PR #74 and 403'd.
	const PATHS = ['/api/health', '/api/market-news?limit=5', '/api/assets', '/api/screener?mode=sectors'];
	const results = await Promise.all(
		PATHS.map(
			(path) =>
				fetch(`https://www.valphasignet.xyz${path}`, { signal: AbortSignal.timeout(8_000) })
					.then(() => true)
					.catch(() => false)
		)
	);
	const anyOk = results.some(Boolean);
	// KV write diet (#218): only WRITE when the value actually changes —
	// success ('0') was writing every 5-min tick (288/day for a constant).
	// The 24h TTL means the key self-cleans when writes stop.
	try {
		const cur = Number((await env.API_CACHE.get('vercel:warm-fails')) ?? '0');
		const next = anyOk ? 0 : cur + 1;
		if (next !== cur) {
			await env.API_CACHE.put('vercel:warm-fails', String(next), { expirationTtl: 86_400 });
		}
	} catch {
		/* telemetry only */
	}
	return results;
}

/** Record prices to Supabase (sparklines). ~5-min cadence, stamp-guarded so
 *  a tick missed by a stalled cron runs on the next minute instead of
 *  leaving a gap. */
export async function tickRecordPrices(env: Env): Promise<void> {
	if (!(await shouldRun(env, 'record-prices', 4.5 * 60_000))) return;
	await recordPricesToSupabase(env);
	await setStamp(env, 'record-prices');
}

/** High-impact economic event check. ~4h cadence. The stamp is the catch-up:
 *  any tick inside the WIDENED window (first 15 min, was 5) runs it if the
 *  last success is >3.5h old — a stalled cron at HH:00 no longer blacks out
 *  alerts for 4h. */
export async function tickEconomicCheck(env: Env): Promise<unknown> {
	if (!(await shouldRun(env, 'economic', 3.5 * 3_600_000))) return undefined;
	const r = await handleEconomicCheck(env);
	// A run that did nothing because a storage read failed stays unstamped,
	// so the next minute inside the window retries it (same catch-up as a
	// stalled cron) instead of waiting another 4 hours.
	if (!r.failed) await setStamp(env, 'economic');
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
		await setStamp(env, 'evaluate-alerts');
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
 * Window: 22:05–22:20 UTC, Mon–Fri — AFTER the whole Vercel hour, on
 * purpose. On the Hobby plan a job scheduled at 21:00 can be invoked any
 * time up to 21:59, and it is regularly delayed or skipped. Earlier windows
 * (21:05–21:14, then 21:25–21:40) kept racing that delay and "caught" a
 * miss every weekday, paging the owner at 04:06 ICT for expected behavior.
 * Waiting until the hour has fully closed lets a merely-delayed Vercel run
 * land first — the route dedupe then no-ops the ping (digests: 0, no owner
 * alert) — so only a genuinely skipped cron pages the owner. Worst-case
 * digest arrival ~05:20 ICT, acceptable for an end-of-day summary.
 *
 * Most of the 2026-10 misses had one cause: the ZTX host proxy in the app
 * forwarded every Vercel cron invocation away from the app from 2026-09-25
 * until it was removed on 2026-12-22.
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
		await setStamp(env, 'digest-catchup');
		const out = (await res.json().catch(() => null)) as { digests?: number; ms?: number } | null;
		console.log('[cron] digest catch-up ping ok (route deduped if the Vercel cron already ran)');
		// Vercel-cron-miss + Hobby-timeout telemetry (owner LINE, once each
		// per day — the catch-up stamp itself guarantees one run per day).
		if (out && typeof out.digests === 'number' && out.digests > 0) {
			await notifyOwner(
				env,
				`quota:digest-miss:${new Date().toISOString().slice(0, 10)}`,
				3_600_000 * 24,
				`⚠️ Vercel cron missed the 21:00 UTC digest — catch-up delivered ${out.digests} digest(s). Hobby cron reliability issue, not a route failure.`
			);
		}
		if (out && typeof out.ms === 'number' && out.ms > 45_000) {
			await notifyOwner(
				env,
				`quota:digest-slow:${new Date().toISOString().slice(0, 10)}`,
				3_600_000 * 24,
				`⚠️ Digest run took ${Math.round(out.ms / 1000)}s — approaching the 60s Hobby function ceiling (~50-60 users). Time for the batched-sends PR / Vercel Pro.`
			);
		}
	} catch (e) {
		console.error('[cron] digest catch-up ping failed:', e instanceof Error ? e.message : e);
		captureCron('digest-catchup-ping', e);
	}
}

/**
 * Owner notification — ONE LINE text to the first ADMIN_USER_IDS entry
 * (resolved to their linked LINE account), KV-stamp deduped. Falls back to
 * an in-app critical notification row when the owner isn't LINE-linked, so
 * the signal is never lost. Used by quota thresholds + Vercel health.
 */
async function notifyOwner(env: Env, stampKey: string, stampGapMs: number, text: string): Promise<void> {
	try {
		if (!(await shouldRun(env, stampKey, stampGapMs))) return;
		await setStamp(env, stampKey);
		const ownerId = (env.ADMIN_USER_IDS || '').split(',')[0]?.trim();
		if (!ownerId) return;
		const { sendOwnerLineText } = await import('./line-push');
		const { getLineLinkedUsers, createNotification } = await import('./supabase-rest');
		const linked = await getLineLinkedUsers(env).catch(() => new Map<string, string>());
		const lineId = linked.get(ownerId);
		if (lineId && (await sendOwnerLineText(env, lineId, text))) return;
		// Fallback (or LINE push failed): an in-app row for the owner.
		await createNotification(env, {
			user_id: ownerId,
			alert_rule_id: null,
			symbol: '',
			title: 'Ops alert',
			message: text,
			metric: 'price',
			current_value: null,
			threshold_value: null,
			is_read: false,
			type: 'smart',
			severity: 'critical',
			action_url: '/ops'
		}).catch(() => {});
	} catch (e) {
		console.error('[quota] notifyOwner failed:', e);
	}
}

/** How old the alert-chain heartbeat may be before the owner is told. */
const CRON_STALL_ALERT_MS = 15 * 60_000;

/**
 * Cron-stall watchdog. The every-minute cron is the ONLY thing that runs the
 * price-alert chain. The demand-warm on the fetch path refreshes quotes when
 * the cron stalls, but never re-ran alerts, so quotes looked healthy while
 * alerts were dead and nothing told the owner. Reads the `warm-alerts`
 * heartbeat and pages the owner (deduped to once an hour) when it is stale.
 * Called from the demand-warm path, which only runs when the cron has been
 * quiet, and from the quota guard for a chain that keeps failing.
 */
export async function checkAlertChainStall(env: Env): Promise<void> {
	try {
		const last = await getStamp(env, 'warm-alerts');
		if (last === null) return;
		const ageMs = Date.now() - last;
		if (ageMs < CRON_STALL_ALERT_MS) return;
		const minutes = Math.round(ageMs / 60_000);
		await notifyOwner(
			env,
			`quota:cron-stalled:${Math.floor(Date.now() / 3_600_000)}`,
			3_600_000,
			`⚠️ Cron stalled — the price-alert chain last completed ${minutes} min ago. Alerts are NOT being evaluated. Check the Cloudflare cron triggers, then re-run POST /cron/alert-check.`
		);
	} catch {
		/* telemetry read only */
	}
}

/** Resend free-tier daily email ceiling (100) — warn with headroom. */
const EMAIL_DAY_WARN = 80;
/** LINE OA free plan monthly ceiling (200) — warn with headroom. */
const LINE_MONTH_WARN = 150;
/** Consecutive keep-warm failures before "Vercel down". */
const VERCEL_DOWN_FAILS = 3;

/**
 * Quota + Vercel health guard (every ~10 min, exclusive slot :x8). Reads
 * the two send ledgers, the warm-fail counter, and alerts the owner once
 * per threshold per day (KV-deduped inside notifyOwner).
 */
export async function tickQuotaGuard(env: Env): Promise<void> {
	const { readQuotaUsage } = await import('./supabase-rest');
	const usage = await readQuotaUsage(env);
	if (usage) {
		if (usage.emailToday >= EMAIL_DAY_WARN) {
			const top = usage.topEmail
				.slice(0, 3)
				.map((t) => `${t.user_id.slice(0, 10)}… ${t.n}`)
				.join(' · ');
			await notifyOwner(
				env,
				`quota:email-warn:${new Date().toISOString().slice(0, 10)}`,
				3_600_000 * 24,
				`⚠️ Resend quota — ${usage.emailToday}/100 emails today.${top ? ` Top: ${top}` : ''}`
			);
		}
		if (usage.lineMonth >= LINE_MONTH_WARN) {
			const top = usage.topLine
				.slice(0, 3)
				.map((t) => `${t.user_id.slice(0, 10)}… ${t.n}`)
				.join(' · ');
			await notifyOwner(
				env,
				`quota:line-warn:${new Date().toISOString().slice(0, 10)}`,
				3_600_000 * 24,
				`⚠️ LINE quota — ${usage.lineMonth}/200 pushes this month.${top ? ` Top: ${top}` : ''}`
			);
		}
	}
	try {
		const fails = Number((await env.API_CACHE.get('vercel:warm-fails')) ?? '0');
		if (fails >= VERCEL_DOWN_FAILS) {
			await notifyOwner(
				env,
				`quota:vercel-down:${Math.floor(Date.now() / 3_600_000)}`,
				3_600_000,
				`⚠️ Vercel unreachable — ${fails} consecutive keep-warm failures (~${fails * 5} min). Check Vercel status / redeploy.`
			);
		}
	} catch {
		/* telemetry read only */
	}
	// Also from here: catches a chain that keeps failing while the cron ticks.
	await checkAlertChainStall(env);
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
	await setStamp(env, 'prune');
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
	return day >= 1 && day <= 5 && now.getUTCHours() === 22 && now.getUTCMinutes() >= 5 && now.getUTCMinutes() < 20;
}
export function isQuotaGuardWindow(now: Date): boolean {
	const m = now.getUTCMinutes();
	return m % 10 === 8 || m % 10 === 9;
}
export function isHistoryWarmWindow(now: Date): boolean {
	return now.getUTCMinutes() % 15 === 0;
}
/** Keep-warm window: US market hours ±2h. Regular session is 13:30–21:00 UTC
 * (EST) / 14:30–20:00 UTC (EDT) — 12:00–23:00 covers both plus pre-market
 * warm-up and the 22:05–22:20 digest catch-up, weekdays only. */
export function isKeepWarmWindow(now: Date): boolean {
	const day = now.getUTCDay();
	const h = now.getUTCHours();
	return day >= 1 && day <= 5 && h >= 12 && h < 23;
}
export function isDailyPruneWindow(now: Date): boolean {
	return now.getUTCHours() === 3;
}
