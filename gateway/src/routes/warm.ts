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
import { isMarketOpen, isCryptoSymbol, TTL_OPEN_SECS } from '../market-hours';
import { readFreshQuotes, upsertQuotes, recordWarmRun } from '../db';
import { cachePut, quoteKey } from '../cache';
import { quoteTtlSeconds } from '../market-hours';
import { fetchQuotes } from '../providers/finnhub';
import { fetchYahooQuotes } from '../providers/yahoo';
import { getHeldSymbols, getAlertRuleSymbols } from '../lib/supabase-rest';

/** Fallback when the Supabase held-symbols query fails or returns nothing. */
const FALLBACK_SYMBOLS = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA', 'BRK.B'];

/** Crypto symbols to keep warm 24/7 (Yahoo Finance, no budget DO). */
const CRYPTO_WARM_SYMBOLS = ['BTC-USD', 'ETH-USD', 'SOL-USD', 'BNB-USD', 'XRP-USD', 'ADA-USD', 'DOGE-USD', 'AVAX-USD'];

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

	// ----- Stock warm (gated on US market hours to spare Finnhub budget) -----
	if (marketOpen) {
		const ttl = quoteTtlSeconds();
		const cutoff = new Date(Date.now() - ttl * 1000).toISOString();
		// Dynamic warm list: the union of symbols users actually hold AND symbols
		// with active price/change_percent alert rules, so every user hits L2
		// (D1) instead of triggering L3 Finnhub refreshes for non-warmed
		// tickers. Falls back to the hardcoded set on failure.
		const alertSyms = await getAlertRuleSymbols(env);
		const stockSymbols = [...new Set([...held.filter((s) => !isCryptoSymbol(s)), ...alertSyms])].slice(0, 80);
		const warmList = stockSymbols.length > 0 ? stockSymbols : FALLBACK_SYMBOLS;
		const fresh = await readFreshQuotes(env.DB, warmList, cutoff).catch(() => []);
		const freshSyms = new Set(fresh.map((q) => q.symbol));
		const missing = stockSymbols.filter((s) => !freshSyms.has(s));

		freshCount += fresh.length;
		if (missing.length > 0) {
			const got = await fetchQuotes(env, missing, { acquireTimeoutMs: 5000, retries: 4, retryDelayMs: 800 });
			for (const q of got.values()) toUpsert.push(q);
			await Promise.all([...got.values()].map((q) => cachePut(quoteKey(q.symbol), q, ttl)));
			freshCount += got.size;
			failed += missing.length - got.size;
		}
	}

	// ----- Crypto warm (always runs — 24/7 market, Yahoo Finance, no budget DO) -----
	{
		// Held *-USD coins are warmed alongside the hardcoded set so free-text
		// picks (e.g. LINK-USD) get cached like the stocks path after a user
		// adds them, instead of every read hitting Yahoo live.
		const cryptoSymbols = [...new Set([...CRYPTO_WARM_SYMBOLS, ...held.filter(isCryptoSymbol)])];
		const cryptoTtl = TTL_OPEN_SECS;
		const cryptoCutoff = new Date(Date.now() - cryptoTtl * 1000).toISOString();
		const cryptoFresh = await readFreshQuotes(env.DB, cryptoSymbols, cryptoCutoff).catch(() => []);
		const cryptoFreshSyms = new Set(cryptoFresh.map((q) => q.symbol));
		const cryptoMissing = cryptoSymbols.filter((s) => !cryptoFreshSyms.has(s));

		freshCount += cryptoFresh.length;
		if (cryptoMissing.length > 0) {
			const got = await fetchYahooQuotes(env, cryptoMissing);
			for (const q of got.values()) toUpsert.push(q);
			await Promise.all([...got.values()].map((q) => cachePut(quoteKey(q.symbol), q, cryptoTtl)));
			freshCount += got.size;
			failed += cryptoMissing.length - got.size;
		}
	}

	if (toUpsert.length > 0) {
		await upsertQuotes(env.DB, toUpsert).catch(() => {});
	}

	const ms = Date.now() - start;
	const result: WarmResult = {
		ok: true,
		fresh: freshCount,
		failed,
		ms,
		...(marketOpen ? {} : { skipped: true, reason: 'stock warm skipped (market closed), crypto warmed' })
	};
	await recordWarmRun(env.DB, toRunRow(startedAt, result)).catch(() => {});
	console.log(`[warm] stocks:${marketOpen ? 'on' : 'off'} crypto:on | fresh: ${freshCount} | failed: ${failed} | ${ms}ms`);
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
