/**
 * `GET /ops-stats` (admin) — launch-capacity + pipeline-health metrics for
 * the /ops dashboard. Read-only: D1 aggregates + cron stamps, every
 * section fail-soft (a null section renders as "unknown", never a 500).
 *
 * Mirrors the test-* admin routes' auth model (internal secret OR
 * ADMIN_USER_IDS). The BFF `/api/admin/ops` proxies this and layers the
 * Supabase-side metrics (email_logs, prefs, tiers) on top.
 */
import type { Env } from '../env';
import { readQuotaUsage } from '../lib/supabase-rest';
import { getStamp } from '../lib/schedule';

/** Cron-stamp jobs → expected max age (ms) before the chip goes red. */
const STAMP_JOBS: Array<{ job: string; maxAgeMs: number }> = [
	// The alert chain's heartbeat: stamped when a minute's warm → alert-check
	// run completes. Red here means price alerts are not being evaluated.
	{ job: 'warm-alerts', maxAgeMs: 5 * 60_000 },
	{ job: 'evaluate-alerts', maxAgeMs: 11 * 60_000 },
	{ job: 'record-prices', maxAgeMs: 6 * 60_000 },
	{ job: 'economic', maxAgeMs: 4 * 3_600_000 + 15 * 60_000 },
	{ job: 'prune', maxAgeMs: 24 * 3_600_000 + 3_600_000 }
];

interface WarmRow { n: number; latest: string | null; failRuns: number }
interface QuoteRow { total: number; latest: string | null; stale5m: number; stale1h: number }
interface AiRow { n: number; daily: number; economic: number; stock: number }

export async function handleOpsStats(env: Env): Promise<Response> {
	const now = Date.now();
	const hourAgoIso = new Date(now - 3_600_000).toISOString();
	const fiveMinAgoIso = new Date(now - 300_000).toISOString();
	const hourAgo5 = new Date(now - 3_600_000).toISOString();
	const todayPrefix = new Date(now).toISOString().slice(0, 10);

	const [warm, quotes, ai, stampList, quota, warmFails] = await Promise.all([
		env.DB
			.prepare(
				`SELECT COUNT(*) AS n, MAX(started_at) AS latest,
					SUM(CASE WHEN failed > 0 THEN 1 ELSE 0 END) AS failRuns
				FROM warm_runs WHERE started_at > ?`
			)
			.bind(hourAgoIso)
			.first<WarmRow>()
			.catch(() => null),
		env.DB
			.prepare(
				`SELECT COUNT(*) AS total, MAX(updated_at) AS latest,
					SUM(CASE WHEN updated_at < ? THEN 1 ELSE 0 END) AS stale5m,
					SUM(CASE WHEN updated_at < ? THEN 1 ELSE 0 END) AS stale1h
				FROM cached_quotes`
			)
			.bind(fiveMinAgoIso, hourAgo5)
			.first<QuoteRow>()
			.catch(() => null),
		env.DB
			.prepare(
				`SELECT COUNT(*) AS n,
					SUM(CASE WHEN cache_key LIKE 'daily-briefing%' THEN 1 ELSE 0 END) AS daily,
					SUM(CASE WHEN cache_key LIKE 'economic%' THEN 1 ELSE 0 END) AS economic,
					SUM(CASE WHEN cache_key LIKE 'stock%' THEN 1 ELSE 0 END) AS stock
				FROM ai_insights WHERE created_at >= ?`
			)
			.bind(todayPrefix)
			.first<AiRow>()
			.catch(() => null),
		// Read through the scheduler's own getStamp (D1 first, KV fallback) —
		// the same source the cron guards decide by.
		Promise.all(
			STAMP_JOBS.map(async ({ job, maxAgeMs }) => {
				const ts = await getStamp(env, job).catch(() => null);
				return {
					job,
					lastRunMs: ts,
					ageMs: ts ? now - ts : null,
					maxAgeMs
				};
			})
		),
		readQuotaUsage(env),
		env.API_CACHE.get('vercel:warm-fails').catch(() => null)
	]);

	return Response.json({
		ok: true,
		ts: new Date(now).toISOString(),
		warm: warm
			? { runsLastHour: warm.n ?? 0, latest: warm.latest, failRuns: warm.failRuns ?? 0 }
			: null,
		quotes: quotes
			? {
					total: quotes.total ?? 0,
					latest: quotes.latest,
					stale5m: quotes.stale5m ?? 0,
					stale1h: quotes.stale1h ?? 0
				}
			: null,
		aiToday: ai
			? { total: ai.n ?? 0, daily: ai.daily ?? 0, economic: ai.economic ?? 0, stock: ai.stock ?? 0 }
			: null,
		quota,
		vercel: {
			warmFails: Number(warmFails ?? '0') || 0,
			reachable: Number(warmFails ?? '0') < 3
		},
		stamps: stampList
	});
}
