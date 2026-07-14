/**
 * `GET /history/:symbol?range=1y&interval=1d` — read-through OHLCV cache.
 *
 * Cascade mirrors quotes:
 *   - **L1** Workers Cache API (per symbol+range+interval, regional)
 *   - **L2** D1 `cached_history` (fresh-by-TTL)
 *   - **L3** Yahoo Finance (crumb/cookie auth'd)
 *
 * TTL is market-aware: 5 min during cash session, 1 hour when closed.
 * Stale D1 data is served as fallback if Yahoo fails.
 */
import type { Env } from '../env';
import { isMarketOpen } from '../market-hours';
import { cacheGet, cachePut } from '../cache';
import { fetchYahooHistory } from '../providers/yahoo';

const TTL_OPEN_SECS = 5 * 60;
const TTL_CLOSED_SECS = 60 * 60;

function historyTtl(): number {
	return isMarketOpen() ? TTL_OPEN_SECS : TTL_CLOSED_SECS;
}

function historyKey(symbol: string, range: string, interval: string): string {
	return `history/${symbol}/${range}/${interval}`;
}

export async function handleHistory(
	env: Env,
	symbol: string,
	search: URLSearchParams
): Promise<Response> {
	const sym = symbol.toUpperCase();
	const range = search.get('range') || '1y';
	const interval = search.get('interval') || '1d';
	const key = historyKey(sym, range, interval);
	const ttl = historyTtl();

	// --- L1: Cache API ---
	const l1 = await cacheGet<unknown[]>(key);
	if (l1) return Response.json(l1);

	// --- L2: D1 fresh ---
	const cutoffIso = new Date(Date.now() - ttl * 1000).toISOString();
	const dbRow = await env.DB
		.prepare(
			'SELECT candles FROM cached_history WHERE symbol = ? AND range = ? AND interval = ? AND updated_at > ?'
		)
		.bind(sym, range, interval, cutoffIso)
		.first<{ candles: string }>()
		.catch(() => null);

	if (dbRow) {
		try {
			const candles = JSON.parse(dbRow.candles);
			await cachePut(key, candles, ttl).catch(() => {});
			return Response.json(candles);
		} catch {}
	}

	// --- L3: Yahoo Finance ---
	try {
		const candles = await fetchYahooHistory(sym, range, interval);
		if (candles.length > 0) {
			await Promise.all([
				cachePut(key, candles, ttl).catch(() => {}),
				env.DB
					.prepare(
						`INSERT INTO cached_history (symbol, range, interval, candles, updated_at)
						VALUES (?, ?, ?, ?, ?)
						ON CONFLICT(symbol, range, interval) DO UPDATE SET
							candles = excluded.candles,
							updated_at = excluded.updated_at`
					)
					.bind(sym, range, interval, JSON.stringify(candles), new Date().toISOString())
					.run()
					.catch(() => {})
			]);
		}
		return Response.json(candles);
	} catch {
		// Stale D1 fallback
		const stale = await env.DB
			.prepare(
				'SELECT candles FROM cached_history WHERE symbol = ? AND range = ? AND interval = ?'
			)
			.bind(sym, range, interval)
			.first<{ candles: string }>()
			.catch(() => null);
		if (stale) {
			try {
				return Response.json(JSON.parse(stale.candles));
			} catch {}
		}
		return Response.json([]);
	}
}
