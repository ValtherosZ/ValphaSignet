export const WARM_SYMBOLS = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA', 'BRK.B'];

import { engineUrl, engineSecret } from '@/lib/server/engine';

export interface WarmResult {
	ok: boolean;
	fresh: number;
	failed: number;
	ms: number;
	skipped?: boolean;
	reason?: string;
	error?: string;
}

/**
 * Proxy to the Rust engine's `/admin/refresh` endpoint. Returns `null` if
 * the engine is unreachable or not configured — callers should fall back
 * to `warmQuotesDirect()` in that case so the SvelteKit side remains
 * functional during engine outages.
 *
 * Uses the shared engine URL resolver (same-deployment `/engine` on Vercel
 * via VERCEL_URL, or ENGINE_URL override). Requires `INTERNAL_API_SECRET`.
 * If either is unset, returns `null` without making a network call.
 */
async function proxyToEngine(): Promise<WarmResult | null> {
	const base = engineUrl();
	const secret = engineSecret();
	if (!base || !secret) return null;

	const start = Date.now();
	try {
		const res = await fetch(`${base}/admin/refresh`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${secret}` },
			signal: AbortSignal.timeout(60_000),
		});
		if (!res.ok) {
			console.warn(`[warm] engine proxy non-OK: ${res.status} ${res.statusText}`);
			return null;
		}
		const data = (await res.json()) as WarmResult;
		return { ...data, ms: Date.now() - start };
	} catch (e: any) {
		console.warn('[warm] engine proxy failed, falling back to direct:', e?.message || e);
		return null;
	}
}

/**
 * Direct Finnhub fetch — the original implementation kept as fallback when
 * the engine is unavailable. Renamed from `warmQuotes` so callers can
 * choose: `warmQuotes()` tries the engine first, then this.
 */
async function warmQuotesDirect(): Promise<WarmResult> {
	const start = Date.now();
	try {
		const { getCachedQuotes, upsertCachedQuotes } = await import('@/lib/db/cached-quotes');
		const { fresh } = await getCachedQuotes(WARM_SYMBOLS);
		const missing = WARM_SYMBOLS.filter((s) => !fresh.has(s));

		let freshCount = fresh.size;
		let failedCount = 0;

		if (missing.length > 0) {
			const FINNHUB_KEY = process.env.FINNHUB_API_KEY || '';
			const FINNHUB_CALL_BUDGET = 55;
			const symbolsToFetch = missing.slice(0, FINNHUB_CALL_BUDGET);
			failedCount += missing.length - symbolsToFetch.length;

			const freshQuotes: any[] = [];

			if (FINNHUB_KEY) {
				const results = await Promise.allSettled(
					symbolsToFetch.map(async (symbol) => {
						const res = await fetch(
							`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${FINNHUB_KEY}`,
							{ signal: AbortSignal.timeout(5000) },
						);
						if (!res.ok) return null;
						const d = await res.json();
						if (!d.c || d.c <= 0) return null;
						return {
							symbol,
							price: d.c,
							change: d.d || 0,
							changePercent: d.dp || 0,
							high: d.h || d.c,
							low: d.l || d.c,
							open: d.o || d.c,
							previousClose: d.pc || d.c,
						};
					}),
				);

				for (let i = 0; i < results.length; i++) {
					const r = results[i];
					if (r.status === 'fulfilled' && r.value) {
						freshQuotes.push(r.value);
					} else {
						failedCount++;
					}
				}
			} else {
				failedCount = missing.length;
			}

			if (freshQuotes.length > 0) {
				await upsertCachedQuotes(freshQuotes).catch((e: any) =>
					console.error('[warm] cache write failed:', e?.message || e),
				);
				freshCount += freshQuotes.length;
			}
		}

		const ms = Date.now() - start;
		console.log(
			`[warm] ${WARM_SYMBOLS.length} symbols | fresh: ${freshCount} | failed: ${failedCount} | ${ms}ms`,
		);
		return { ok: true, fresh: freshCount, failed: failedCount, ms };
	} catch (e: any) {
		const ms = Date.now() - start;
		console.error('[warm] error:', e?.message || e);
		return {
			ok: false,
			fresh: 0,
			failed: WARM_SYMBOLS.length,
			ms,
			error: e?.message || 'unknown',
		};
	}
}

/**
 * Refresh the cached quotes. Tries the Rust engine first (single network
 * hop, market-hours-aware, rate-limited fan-out); falls back to direct
 * Finnhub calls if the engine is unreachable or not configured.
 *
 * Callers (SvelteKit cron + manual trigger) don't need to care which path
 * ran — the WarmResult shape is identical.
 */
export async function warmQuotes(): Promise<WarmResult> {
	const fromEngine = await proxyToEngine();
	if (fromEngine) {
		console.log(
			`[warm] via engine: fresh=${fromEngine.fresh} failed=${fromEngine.failed}` +
				(fromEngine.skipped ? ` skipped (${fromEngine.reason})` : '') +
				` ${fromEngine.ms}ms`,
		);
		return fromEngine;
	}
	return warmQuotesDirect();
}
