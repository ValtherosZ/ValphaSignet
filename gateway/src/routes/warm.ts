/**
 * `POST /cron/warm` — pre-open warm of `cached_quotes` for held symbols.
 *
 * Invoked by a Cloudflare Cron Trigger (configured in `wrangler.jsonc`). The
 * schedule targets a pre-open window so the warm completes before user
 * traffic begins — avoiding overlap with serving under the shared Finnhub
 * budget (see `finnhub-budget.do.ts`).
 *
 * Port of `src/lib/server/warm.ts` direct-Finnhub path. Writes back through
 * D1 in a single batched transaction to respect the D1 write budget, and
 * records a `warm_runs` telemetry row.
 */
import type { CachedQuote, Env, WarmResult } from '../env';
import { isMarketOpen } from '../market-hours';
import { readFreshQuotes, upsertQuotes, recordWarmRun } from '../db';
import { cachePut, quoteKey } from '../cache';
import { quoteTtlSeconds } from '../market-hours';
import { fetchQuotes } from '../providers/finnhub';

/** Symbols to keep warm. Mirrors `WARM_SYMBOLS` in `src/lib/server/warm.ts`. */
const WARM_SYMBOLS = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA', 'BRK.B'];

/**
 * @param force bypass the market-hours gate (operator-triggered refresh from
 *   `/admin/refresh`; the scheduled cron leaves it `false` to spare the budget).
 */
export async function handleWarm(env: Env, force = false): Promise<Response> {
	const start = Date.now();
	const startedAt = new Date().toISOString();

	// Market-hours gate: skip on weekends (the cron runs weekdays only, but
	// a holiday still wastes fetches). Honour it to spare the Finnhub budget.
	// `force` (operator refresh) bypasses it.
	if (!force && !isMarketOpen()) {
		const result: WarmResult = {
			ok: true,
			fresh: 0,
			failed: 0,
			ms: Date.now() - start,
			skipped: true,
			reason: 'market closed'
		};
		await recordWarmRun(env.DB, toRunRow(startedAt, result)).catch(() => {});
		return Response.json(result);
	}

	const ttl = quoteTtlSeconds();
	const cutoff = new Date(Date.now() - ttl * 1000).toISOString();
	const fresh = await readFreshQuotes(env.DB, WARM_SYMBOLS, cutoff).catch(() => []);
	const freshSyms = new Set(fresh.map((q) => q.symbol));
	const missing = WARM_SYMBOLS.filter((s) => !freshSyms.has(s));

	let freshCount = fresh.length;
	let failed = 0;
	const toUpsert: CachedQuote[] = [];

	if (missing.length > 0) {
		const got = await fetchQuotes(env, missing);
		for (const q of got.values()) {
			toUpsert.push(q);
			await cachePut(quoteKey(q.symbol), q, ttl);
		}
		freshCount += got.size;
		failed = missing.length - got.size;
	}

	if (toUpsert.length > 0) {
		await upsertQuotes(env.DB, toUpsert).catch(() => {});
	}

	const ms = Date.now() - start;
	const result: WarmResult = { ok: true, fresh: freshCount, failed, ms };
	await recordWarmRun(env.DB, toRunRow(startedAt, result)).catch(() => {});
	console.log(`[warm] ${WARM_SYMBOLS.length} symbols | fresh: ${freshCount} | failed: ${failed} | ${ms}ms`);
	return Response.json(result);
}

/** Shape a WarmResult into the `warm_runs` row recordWarmRun expects. */
function toRunRow(
	startedAt: string,
	r: WarmResult
): { started_at: string; ms: number; fresh: number; failed: number; skipped: boolean; reason: string | null } {
	return {
		started_at: startedAt,
		ms: r.ms,
		fresh: r.fresh,
		failed: r.failed,
		skipped: !!r.skipped,
		reason: r.reason ?? null
	};
}
