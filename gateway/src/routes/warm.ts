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
import * as Sentry from '@sentry/cloudflare';
import { isMarketOpen, isCryptoSymbol, TTL_OPEN_SECS } from '../market-hours';
import { readQuotes, upsertQuotes, recordWarmRun } from '../db';
import { cachePut, quoteKey } from '../cache';
import { quoteTtlSeconds } from '../market-hours';
import { fetchQuotes } from '../providers/finnhub';
import { fetchYahooQuotes } from '../providers/yahoo';
import { getHeldSymbols, getAlertRuleSymbols } from '../lib/supabase-rest';
import { captureCron } from '../lib/cron-telemetry';

/** Fallback when the Supabase held-symbols query fails or returns nothing. */
const FALLBACK_SYMBOLS = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA', 'BRK.B'];

/** Crypto symbols to keep warm 24/7 (Yahoo Finance, no budget DO). */
const CRYPTO_WARM_SYMBOLS = ['BTC-USD', 'ETH-USD', 'SOL-USD', 'BNB-USD', 'XRP-USD', 'ADA-USD', 'DOGE-USD', 'AVAX-USD'];

/**
 * NO per-symbol fail markers here — by design, since the 2026-09-22 incident:
 * the first market-open run of a provider blip had the old poison-marker guard
 * mark ALL symbols (6h TTLs) and warm went silent (fresh:0/failed:0) from
 * market open. Every stale symbol is now attempted on every warm run: fetch
 * failures stay VISIBLE (failed>0 → Sentry warning below) and the retry cost
 * is trivial — warm only fetches stale/missing symbols and the Finnhub budget
 * DO bounds the spend. A provider-level circuit breaker, if ever needed,
 * belongs in the fetch/budget layer — never as per-symbol KV skips here.
 */

/**
 * warm_runs sampling state (per-isolate — approximate across isolates, by
 * design; see the record block in handleWarm).
 */
let warmRunCounter = 0;
let lastRecordedSkipped = false;

/**
 * @param force bypass the market-hours gate (operator-triggered refresh from
 *   `/admin/refresh`; the scheduled cron leaves it `false` to spare the budget).
 */
export async function handleWarm(env: Env, force = false): Promise<Response> {
	const start = Date.now();
	const startedAt = new Date().toISOString();
	const marketOpen = force || isMarketOpen();

	let freshCount = 0;
	let failed = 0;
	const toUpsert: CachedQuote[] = [];

	// Held symbols are fetched ALWAYS (not just when the stock market is open)
	// so the crypto warm below can include user-held *-USD coins (24/7 market).
	const held = await getHeldSymbols(env);

	// ----- Dynamic warm lists ----------------------------------------------
	// Stocks: union of held + alert-rule symbols so every user hits L2 (D1)
	// instead of triggering L3 Finnhub refreshes for non-warmed tickers;
	// falls back to the hardcoded set on failure. Alert symbols are filtered
	// to stocks — a price alert on e.g. BTC-USD must not reach the Finnhub
	// stock path (it would fail every minute: Sentry noise + a warm_runs row
	// per run via the failed>0 telemetry gate). Crypto alerts are covered by
	// the crypto path below. Crypto: hardcoded 24/7 set + user-held *-USD
	// coins (free-text picks like LINK-USD get cached too).
	// Read ALWAYS, not only while the stock market is open: crypto alerts on
	// watchlisted (not held) coins need warming 24/7 too.
	// A failed read is logged here (rest() already reported it to Sentry):
	// held symbols still warm, alert-only symbols wait for the next tick.
	const alertSyms = await getAlertRuleSymbols(env).catch((e) => {
		console.warn(
			'[warm] alert-rule symbols unavailable; warming held symbols only:',
			e instanceof Error ? e.message : e
		);
		return [] as string[];
	});
	// Crypto alert symbols join the crypto warm list (Yahoo, unbudgeted).
	// Until now only HELD coins were warmed, so an alert on a watchlisted coin
	// never had a quote row and alert-check skipped it every minute, silently.
	// Capped so a long tail of alert symbols cannot fan out one fetch each.
	const ALERT_CRYPTO_CAP = 20;
	const alertCrypto = alertSyms.filter((s) => isCryptoSymbol(s)).slice(0, ALERT_CRYPTO_CAP);
	// Cap 50 (was 80): the budget DO's sustained refill is ~54 tokens/min — a
	// fully-stale 80-symbol list could NEVER complete a pass (every tick
	// starved its tail, burning retries). 50 fits under sustained refill so a
	// stale warm converges within one or two ticks.
	const stockSymbols = marketOpen
		? [
				...new Set([
					...held.filter((s) => !isCryptoSymbol(s)),
					...alertSyms.filter((s) => !isCryptoSymbol(s))
				])
			].slice(0, 50)
		: [];
	const stockWarmList = stockSymbols.length > 0 ? stockSymbols : FALLBACK_SYMBOLS;
	const cryptoSymbols = [...new Set([...CRYPTO_WARM_SYMBOLS, ...held.filter(isCryptoSymbol), ...alertCrypto])];

	// ----- ONE freshness read for both asset classes ------------------------
	// Previously two readFreshQuotes calls (one per class) — halved to a
	// single D1 request, partitioned per-symbol in JS by asset-class TTL
	// (stocks follow market hours, crypto the flat 30s open TTL — the same
	// pattern as the quotes cascade). Only market-relevant symbols are read:
	// the stock list drops out entirely when the session is closed.
	const ttlFor = (s: string) => (isCryptoSymbol(s) ? TTL_OPEN_SECS : quoteTtlSeconds());
	const allSymbols = [...new Set([...(marketOpen ? stockWarmList : []), ...cryptoSymbols])];
	const cachedRows = await readQuotes(env.DB, allSymbols).catch(() => [] as CachedQuote[]);
	const freshSyms = new Set<string>();
	for (const q of cachedRows) {
		const ts = new Date(q.updated_at).getTime();
		if (ts > Date.now() - ttlFor(q.symbol) * 1000) freshSyms.add(q.symbol);
	}
	freshCount += freshSyms.size;

	// ----- Crypto warm ALWAYS FIRST (24/7 market, Yahoo Finance, no budget DO) -----
	// Order matters: this block is cheap (one crumb resolve + N fetches, no
	// retry loop). When it ran AFTER stocks, a Finnhub retry storm in the
	// stock phase exhausted the free-plan 50-subrequest budget and the crypto
	// fetches + final D1 upsert died with it (2026-09-25 incident: crypto rows
	// frozen while stocks retry-stormed 20s+ every minute).
	{
		const cryptoFetchList = cryptoSymbols.filter((s) => !freshSyms.has(s));
		if (cryptoFetchList.length > 0) {
			const got = await fetchYahooQuotes(env, cryptoFetchList);
			for (const q of got.values()) toUpsert.push(q);
			await Promise.all([...got.values()].map((q) => cachePut(quoteKey(q.symbol), q, ttlFor(q.symbol))));
			freshCount += got.size;
			failed += cryptoFetchList.length - got.size;
		}
	}

	// ----- Stock warm (gated on US market hours to spare Finnhub budget) -----
	// Retries capped at 2 (was 4): a Finnhub outage previously made each
	// minute's warm re-fetch ALL missing symbols 5× — burning the provider
	// quota (self-sustaining 429 loop) and the invocation's subrequest
	// budget. The every-minute cadence IS the retry — a failed symbol is
	// re-attempted next tick with fresh budget.
	if (marketOpen) {
		const ttl = quoteTtlSeconds();
		const fetchList = stockWarmList.filter((s) => !freshSyms.has(s));
		if (fetchList.length > 0) {
			const got = await fetchQuotes(env, fetchList, { acquireTimeoutMs: 5000, retries: 2, retryDelayMs: 800 });
			for (const q of got.values()) toUpsert.push(q);
			await Promise.all([...got.values()].map((q) => cachePut(quoteKey(q.symbol), q, ttl)));
			freshCount += got.size;

			// Yahoo fallback (bounded): a Finnhub free-tier throttle/outage must
			// not leave stock rows aging — the 2026-09-25 incident ran 0-1/10
			// fetched for 1h+ while users' quotes went stale. The serving path
			// already falls back per-request; this keeps the WARM cache itself
			// healthy. Held symbols first (the list is held-then-alerts
			// ordered); cap 16 (2× the serving cap, was 8 when the list was 80)
			// stays inside the free-plan subrequest budget alongside the crypto
			// phase + Finnhub attempts — NOT unbounded in missing.length, or a
			// full outage would fan out 50 Yahoo fetches + puts and blow the
			// budget it's trying to save.
			const missing = fetchList.filter((s) => !got.has(s));
			if (missing.length > 0) {
				const fallback = await fetchYahooQuotes(env, missing.slice(0, 16));
				for (const q of fallback.values()) toUpsert.push(q);
				await Promise.all([...fallback.values()].map((q) => cachePut(quoteKey(q.symbol), q, ttl).catch(() => {})));
				freshCount += fallback.size;
				failed += fetchList.length - got.size - fallback.size;
			} else {
				failed += fetchList.length - got.size;
			}
		}
	}

	if (toUpsert.length > 0) {
		await upsertQuotes(env.DB, toUpsert).catch((e) => {
			// Was fully swallowed: quotes fetched but never persisted = the
			// next tick refetches the SAME symbols, burning Finnhub budget in
			// a silent loop (and D1 readers keep serving stale). Make it loud.
			console.error('[warm] D1 upsert failed:', e instanceof Error ? e.message : e);
			captureCron('warm-upsert', e);
		});
	}

	const ms = Date.now() - start;
	const result: WarmResult = {
		ok: true,
		fresh: freshCount,
		failed,
		ms,
		...(marketOpen ? {} : { skipped: true, reason: 'stock warm skipped (market closed), crypto warmed' })
	};
	// Sampled telemetry: a warm_runs row EVERY minute (~1,440/day) dominated
	// the D1 write budget while adding little signal over the console/Sentry
	// paths. Keep a 1-in-5 heartbeat and ALWAYS record state changes
	// (failures, skipped-gate flips) so incident forensics keep full
	// resolution. The `[warm]` console line below still logs every run.
	const skipped = !!result.skipped;
	const shouldRecord = failed > 0 || skipped !== lastRecordedSkipped || ++warmRunCounter % 5 === 0;
	lastRecordedSkipped = skipped;
	if (shouldRecord) {
		await recordWarmRun(env.DB, toRunRow(startedAt, result)).catch(() => {});
	}
	console.log(`[warm] stocks:${marketOpen ? 'on' : 'off'} crypto:on | fresh: ${freshCount} | failed: ${failed} | ${ms}ms`);
	if (failed > 0) {
		// Degraded-but-complete: warning (not error), searchable via the
		// cron_job tag, numbers in setContext (not indexed, keeps events
		// uniform). Flushed explicitly — on the cron path nothing else does.
		Sentry.withScope((scope) => {
			scope.setTag('cron_job', 'warm');
			scope.setLevel('warning');
			scope.setContext('warm_result', { fresh: freshCount, failed, ms, marketOpen });
			Sentry.captureMessage(`Warm completed with ${failed} failed symbol(s)`);
		});
		void Sentry.flush(5_000);
	}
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
